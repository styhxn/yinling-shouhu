import type { AppDb, DbRoleplaySession } from "../../store/db.js";
import { ROLEPLAY_SCENARIOS, type RoleplayScenario } from "./roleplay.js";

export type SkillDimension = {
  name: string;
  score: number;
  previousScore: number | null;
  delta: number | null;
  trend: "up" | "down" | "flat";
  evidence: string | null;
};

export type DrillRecord = {
  sessionId: string;
  scenarioId: string;
  scenarioTitle: string;
  total: number;
  createdAt: number;
};

export type AntiFraudGrowthProfile = {
  elderId: string;
  generatedAt: number;
  engine: "rules";
  attempts: number;
  averageScore: number | null;
  level: string;
  dimensions: SkillDimension[];
  weakest: SkillDimension | null;
  recommendedScenarioId: string;
  recommendedReason: string;
  history: DrillRecord[];
  /** 逐字回查：报告里的 evidence 有多少能在长辈原话中找到 */
  quoteFaithfulness: {
    checked: number;
    verified: number;
    pct: number;
    unverified: string[];
  };
};

type ReportLike = {
  total?: number;
  dimensions?: Array<{ name: string; score: number; evidence?: string }>;
};

const DIMENSION_NAMES = ["识别", "拒绝", "求证", "求助", "情绪", "复盘"];

/**
 * 剧本对各维度的训练侧重。推荐时用「综合分」而不是「最近一次分」，
 * 避免一次发挥好就停练弱项。
 */
const SCENARIO_FOCUS: Record<string, string[]> = {
  fake_police: ["拒绝", "求助"],
  fake_investment: ["识别", "求证"],
  fake_health: ["求证", "复盘"]
};

function normalize(text: string): string {
  return text.replace(/\s+/g, "").replace(/[，。！？、；""'‘’]/g, "");
}

function parseReport(session: DbRoleplaySession): ReportLike | null {
  if (!session.report || typeof session.report !== "object") return null;
  return session.report as ReportLike;
}

function dimensionScores(report: ReportLike): Map<string, number> {
  const map = new Map<string, number>();
  for (const dimension of report.dimensions ?? []) {
    if (typeof dimension.score === "number") map.set(dimension.name, dimension.score);
  }
  return map;
}

function scenarioById(id: string): RoleplayScenario | undefined {
  return ROLEPLAY_SCENARIOS.find((item) => item.id === id);
}

/** 历史演练 → 反诈能力画像。纯规则，不调用模型。 */
export function buildGrowthProfile(
  elderId: string,
  sessions: DbRoleplaySession[],
  now = Date.now()
): AntiFraudGrowthProfile {
  const completed = sessions
    .filter((session) => session.status === "completed" && parseReport(session))
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt);

  const latest = completed.at(-1) ?? null;
  const previous = completed.length >= 2 ? completed[completed.length - 2] : null;
  const latestReport = latest ? parseReport(latest) : null;
  const previousReport = previous ? parseReport(previous) : null;
  const latestScores = latestReport ? dimensionScores(latestReport) : new Map();
  const previousScores = previousReport ? dimensionScores(previousReport) : new Map();

  const dimensions: SkillDimension[] = DIMENSION_NAMES.map((name) => {
    const score = latestScores.get(name) ?? 0;
    const previousScore = previousScores.has(name) ? previousScores.get(name)! : null;
    const delta = previousScore === null ? null : score - previousScore;
    const evidence =
      latestReport?.dimensions?.find((item) => item.name === name)?.evidence ?? null;
    return {
      name,
      score,
      previousScore,
      delta,
      trend: delta === null ? "flat" : delta >= 3 ? "up" : delta <= -3 ? "down" : "flat",
      evidence
    };
  });

  const totals = completed
    .map((session) => parseReport(session)?.total)
    .filter((value): value is number => typeof value === "number");
  const averageScore = totals.length
    ? Math.round(totals.reduce((sum, value) => sum + value, 0) / totals.length)
    : null;

  const weakest = dimensions
    .filter((dimension) => dimension.score > 0)
    .sort((a, b) => a.score - b.score)[0] ?? null;

  let recommendedScenarioId = "fake_police";
  let recommendedReason = "从最常见的冒充公检法场景开始练起。";
  if (weakest) {
    const candidates = ROLEPLAY_SCENARIOS.map((scenario) => {
      const focus = SCENARIO_FOCUS[scenario.id] ?? [];
      const focusScores = dimensions
        .filter((dimension) => focus.includes(dimension.name))
        .map((dimension) => dimension.score);
      const focusAvg = focusScores.length
        ? focusScores.reduce((sum, value) => sum + value, 0) / focusScores.length
        : 100;
      // 历史练得少的剧本优先，避免反复只练同一个
      const practiced = completed.filter((session) => session.scenarioId === scenario.id).length;
      return { scenario, focusAvg, practiced };
    }).sort((a, b) => a.focusAvg - b.focusAvg || a.practiced - b.practiced);
    const top = candidates[0];
    if (top) {
      recommendedScenarioId = top.scenario.id;
      recommendedReason = `上次「${weakest.name}」得分最低（${weakest.score}），这次用「${top.scenario.title}」针对性练一练。`;
    }
  }

  // 逐字回查：只检查最近一次报告的 evidence 是否真的出现在长辈原话里
  const transcript = latest?.messages
    .filter((message) => message.role === "elder")
    .map((message) => message.text)
    .join(" ") ?? "";
  const normalizedTranscript = normalize(transcript);
  const evidenceItems = (latestReport?.dimensions ?? [])
    .map((dimension) => dimension.evidence)
    .filter((value): value is string => typeof value === "string" && value.length > 0);
  const unverified = evidenceItems.filter(
    (evidence) => !normalizedTranscript.includes(normalize(evidence))
  );
  const checked = evidenceItems.length;
  const verified = checked - unverified.length;

  const level =
    averageScore === null
      ? "还没有演练记录"
      : averageScore >= 80
        ? "识别得不错"
        : averageScore >= 60
          ? "有基本警惕"
          : "还需要练习";

  return {
    elderId,
    generatedAt: now,
    engine: "rules",
    attempts: completed.length,
    averageScore,
    level,
    dimensions,
    weakest,
    recommendedScenarioId,
    recommendedReason,
    history: completed.slice(-10).reverse().map((session) => {
      const report = parseReport(session);
      return {
        sessionId: session.id,
        scenarioId: session.scenarioId,
        scenarioTitle: scenarioById(session.scenarioId)?.title ?? session.scenarioId,
        total: report?.total ?? 0,
        createdAt: session.createdAt
      };
    }),
    quoteFaithfulness: {
      checked,
      verified,
      pct: checked === 0 ? 100 : Math.round((verified / checked) * 100),
      unverified
    }
  };
}

export function createAntiFraudGrowthService(db: AppDb) {
  async function profile(elderId: string) {
    const sessions = await db.roleplaySessions.listByElder(elderId, 20);
    return buildGrowthProfile(elderId, sessions);
  }

  /** 给 Agent / 前端用的一句话版本 */
  async function summary(elderId: string) {
    const data = await profile(elderId);
    return {
      summary: data.attempts
        ? `已完成 ${data.attempts} 次反诈演练，平均 ${data.averageScore} 分（${data.level}）。${data.recommendedReason}`
        : "还没有反诈演练记录，建议从冒充公检法场景开始。",
      data
    };
  }

  return { profile, summary };
}

export type AntiFraudGrowthService = ReturnType<typeof createAntiFraudGrowthService>;
