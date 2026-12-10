import type { AppDb, DbMedicationLog, DbVitalRecord } from "../../store/db.js";
import type { ModelRouter } from "../llm/types.js";
import { interpretHealthTrend, type HealthNarrative } from "./healthNarrative.js";

export type HealthInsightLevel = "info" | "warn" | "urgent";

export type HealthInsight = {
  id: string;
  kind: "vital_trend" | "vital_outlier" | "adherence" | "missed_pattern";
  level: HealthInsightLevel;
  title: string;
  detail: string;
  evidence: string[];
  action: string;
  /** 引用到的记录 id，供前端 / 评测做逐条回查 */
  sourceIds: string[];
};

export type HealthTrendReport = {
  elderId: string;
  windowDays: number;
  generatedAt: number;
  engine: "rules";
  model: "rules/health-trend-v1";
  vitalsCount: number;
  adherencePct: number | null;
  dueCount: number;
  loggedCount: number;
  insights: HealthInsight[];
};

const DAY = 24 * 60 * 60 * 1000;

type Series = { key: "systolic" | "diastolic" | "glucose"; label: string; unit: string };
const SERIES: Series[] = [
  { key: "systolic", label: "收缩压", unit: "mmHg" },
  { key: "diastolic", label: "舒张压", unit: "mmHg" },
  { key: "glucose", label: "血糖", unit: "mmol/L" }
];

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function slope(values: number[]): number {
  if (values.length < 2) return 0;
  const meanX = (values.length - 1) / 2;
  const meanY = average(values);
  let numerator = 0;
  let denominator = 0;
  values.forEach((value, index) => {
    numerator += (index - meanX) * (value - meanY);
    denominator += (index - meanX) ** 2;
  });
  return denominator === 0 ? 0 : numerator / denominator;
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** 按时间正序取每个指标的有效读数 */
function collectSeries(records: DbVitalRecord[], key: Series["key"]) {
  return records
    .filter((record) => typeof record[key] === "number")
    .slice()
    .sort((a, b) => a.ts - b.ts)
    .map((record) => ({ ts: record.ts, value: record[key] as number, id: record.id }));
}

function outlierThresholds(key: Series["key"]): { low: number; high: number } {
  if (key === "glucose") return { low: 3.9, high: 10 };
  if (key === "diastolic") return { low: 50, high: 100 };
  return { low: 90, high: 150 };
}

/**
 * 主动健康照护引擎：把已有的体征与用药记录转成可解释的洞察。
 * 纯规则实现，不依赖模型 Key；所有结论都能回查到具体记录 id。
 */
export function analyzeHealthTrend(
  vitals: DbVitalRecord[],
  logs: DbMedicationLog[],
  now = Date.now(),
  windowDays = 30
): HealthTrendReport {
  const from = now - windowDays * DAY;
  const inWindow = vitals.filter((record) => record.ts >= from && record.ts <= now);
  const logsInWindow = logs.filter((log) => log.ts >= from && log.ts <= now);
  const insights: HealthInsight[] = [];

  for (const series of SERIES) {
    const points = collectSeries(inWindow, series.key);
    if (points.length < 3) continue;
    const recent = points.slice(-5);
    const thresholds = outlierThresholds(series.key);
    const beyond = recent.filter(
      (point) => point.value < thresholds.low || point.value > thresholds.high
    );
    if (beyond.length >= 2) {
      const values = beyond.map((point) => point.value);
      const high = beyond.filter((point) => point.value > thresholds.high).length >= 2;
      insights.push({
        id: `vital_outlier_${series.key}`,
        kind: "vital_outlier",
        level: "warn",
        title: `${series.label}多次超出常用范围`,
        detail: `最近 ${recent.length} 次记录里有 ${beyond.length} 次${high ? "高于" : "低于"}常用范围（${thresholds.low}–${thresholds.high} ${series.unit}），读数：${values.join("、")}。`,
        evidence: beyond.map(
          (point) =>
            `${new Date(point.ts).toLocaleDateString("zh-CN")} ${series.label} ${point.value} ${series.unit}`
        ),
        action: "把这几天的记录带给家人或医生看看，不要自行调整药量。",
        sourceIds: beyond.map((point) => point.id)
      });
    }

    const trend = slope(recent.map((point) => point.value));
    const perWeek = trend * 7;
    const unitPerWeek = round(Math.abs(perWeek), 1);
    if (points.length >= 5 && unitPerWeek >= 2) {
      const rising = perWeek > 0;
      insights.push({
        id: `vital_trend_${series.key}`,
        kind: "vital_trend",
        level: perWeek > 0 && series.key === "glucose" ? "warn" : "info",
        title: `${series.label}近${recent.length}次${rising ? "逐步升高" : "逐步降低"}`,
        detail: `按最近 ${recent.length} 次记录估算，约${rising ? "上升" : "下降"} ${unitPerWeek} ${series.unit}/周。`,
        evidence: recent.map(
          (point) =>
            `${new Date(point.ts).toLocaleDateString("zh-CN")} ${series.label} ${point.value} ${series.unit}`
        ),
        action: "记录每天的测量时间，复诊时把这份趋势给医生看。",
        sourceIds: recent.map((point) => point.id)
      });
    }
  }

  const taken = logsInWindow.filter((log) => log.status === "taken");
  const skipped = logsInWindow.filter((log) => log.status === "skipped");
  const late = logsInWindow.filter((log) => log.status === "late");
  const total = taken.length + skipped.length + late.length;
  const adherencePct = total === 0 ? null : round((taken.length / total) * 100);

  if (total >= 3 && adherencePct !== null && adherencePct < 80) {
    const bySlot = new Map<string, { taken: number; missed: number; ids: string[] }>();
    for (const log of logsInWindow) {
      const slot = log.scheduledTime?.slice(0, 5) ?? "未指定时间";
      const entry = bySlot.get(slot) ?? { taken: 0, missed: 0, ids: [] };
      if (log.status === "taken") entry.taken += 1;
      else entry.missed += 1;
      entry.ids.push(log.id);
      bySlot.set(slot, entry);
    }
    const worst = Array.from(bySlot.entries())
      .filter(([, entry]) => entry.missed > 0)
      .sort((a, b) => b[1].missed / (b[1].taken + b[1].missed) - a[1].missed / (a[1].taken + a[1].missed))[0];
    insights.push({
      id: "adherence_low",
      kind: "adherence",
      level: adherencePct < 60 ? "warn" : "info",
      title: "用药打卡不太规律",
      detail: `近 ${windowDays} 天共 ${total} 次打卡，按时服用 ${taken.length} 次（${adherencePct}%），漏服 ${skipped.length} 次、延迟 ${late.length} 次。`,
      evidence: worst
        ? [`${worst[0]} 时段漏服 ${worst[1].missed} 次 / 共 ${worst[1].taken + worst[1].missed} 次`]
        : [`近 ${windowDays} 天按时服用 ${adherencePct}%`],
      action: "把药盒放在每天都会看到的地方，或者请家人每天提醒一次。",
      sourceIds: [...skipped, ...late].slice(0, 20).map((log) => log.id)
    });

    if (worst && worst[1].missed >= 2) {
      insights.push({
        id: `missed_pattern_${worst[0].replace(":", "")}`,
        kind: "missed_pattern",
        level: "info",
        title: `${worst[0]} 这个时段容易漏服`,
        detail: `${worst[0]} 时段共 ${worst[1].taken + worst[1].missed} 次记录，其中 ${worst[1].missed} 次没有按时服用。`,
        evidence: worst[1].ids.slice(0, 5),
        action: "可以把这个时段的提醒提前 10 分钟，或让家人在这个时间打个电话。",
        sourceIds: worst[1].ids
      });
    }
  }

  const levelRank: Record<HealthInsightLevel, number> = { urgent: 0, warn: 1, info: 2 };
  insights.sort((a, b) => levelRank[a.level] - levelRank[b.level]);

  return {
    elderId: "",
    windowDays,
    generatedAt: now,
    engine: "rules",
    model: "rules/health-trend-v1",
    vitalsCount: inWindow.length,
    adherencePct,
    dueCount: total,
    loggedCount: taken.length,
    insights
  };
}

export function createHealthTrendService(db: AppDb, modelRouter?: ModelRouter) {
  async function getReport(elderId: string, windowDays = 30, now = Date.now()) {
    const from = now - windowDays * DAY;
    const [vitals, logs] = await Promise.all([
      db.vitals.listByElder(elderId, from, now, 500),
      db.medicationLogs.listByElder(elderId, from, now)
    ]);
    return { ...analyzeHealthTrend(vitals, logs, now, windowDays), elderId };
  }

  /**
   * 事实（规则）+ 解读（模型）双段返回。
   * narrative.source 如实反映真实来源：没有可用的真实模型就是 "rules"。
   */
  async function getReportWithNarrative(elderId: string, windowDays = 30) {
    const report = await getReport(elderId, windowDays);
    const narrative = await interpretHealthTrend(modelRouter, report);
    return { report, narrative };
  }

  /** 给 Agent 看的短摘要：规则结论 + 模型解读（有就带上），不塞完整记录 */
  async function summary(elderId: string, windowDays = 30) {
    const { report, narrative } = await getReportWithNarrative(elderId, windowDays);
    const lines = report.insights.slice(0, 3).map((item) => `${item.title}：${item.detail}`);
    const facts = lines.length
      ? lines.join(" ")
      : "近一段时间体征与用药记录平稳，没有发现明显异常趋势。";
    const advice = narrative.suggestions.map((item) => item.text).join("；");
    const label = narrative.source === "model" ? "AI 解读" : "规则解读";
    return {
      summary: `${facts}（${label}：${narrative.headline}。${advice}）`,
      data: { ...report, narrative }
    };
  }

  return { getReport, getReportWithNarrative, summary };
}

export type HealthTrendService = ReturnType<typeof createHealthTrendService>;
