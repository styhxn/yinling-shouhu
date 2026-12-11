import { z } from "zod";
import type { ModelRouter } from "../llm/types.js";
import type { HealthInsight, HealthTrendReport } from "./healthTrend.js";

/**
 * 规则负责「事实」，模型负责「归因与表达」。
 *
 * 设计要点：
 * 1. 模型只能看到规则算好的事实摘要，不能自己编数据；
 * 2. 每条建议必须挂 cites（引用 insight id），前端与评测都能逐条回查；
 * 3. 模型不可用（Key 失效 / mock / 超时）时降级为规则叙述，并如实标注 source，
 *    绝不把规则拼接伪装成模型输出。
 */

export type HealthNarrativeSource = "model" | "rules";

export type HealthSuggestion = {
  text: string;
  /** 引用到的洞察 id；为空表示未通过校验的兜底建议 */
  cites: string[];
};

export type HealthNarrative = {
  source: HealthNarrativeSource;
  model: string;
  headline: string;
  /** 归因：为什么会这样（只做生活方式层面的可能解释，不做诊断） */
  attribution: string;
  suggestions: HealthSuggestion[];
  cautions: string[];
  /** 降级原因，便于 trace 与答辩时解释兜底行为 */
  fallbackReason?: string;
};

const MODEL_LABEL = "llm/health-narrative-v1";
const RULES_LABEL = "rules/health-trend-v1";

const NarrativeSchema = z.object({
  headline: z.string().min(1).max(40),
  attribution: z.string().min(1).max(200),
  suggestions: z
    .array(
      z.object({
        text: z.string().min(1).max(80),
        cites: z.array(z.string().max(60)).max(6).default([])
      })
    )
    .min(1)
    .max(3),
  cautions: z.array(z.string().min(1).max(80)).max(3).default([])
});

const SYSTEM_PROMPT = `你在「银龄守护」里为长辈解读近 30 天的体征与用药记录。
规则（必须全部遵守）：
1. 只输出 JSON：{"headline":"不超过 20 字的总体判断","attribution":"2-3 句归因，说明可能与哪些生活习惯或记录方式有关","suggestions":[{"text":"一条具体可做的建议","cites":["insight_id"]}],"cautions":["需要提醒的注意事项"]}。
2. 你只能使用 user 消息里给出的事实。不得新增、推算或编造任何数值、日期、指标。
3. 你不得做医学诊断，不得给药品名称、剂量或「停药 / 加量 / 换药」建议；涉及用药调整一律引导到医生。
4. 每条建议的 cites 必须来自 facts[].id，否则视为无效。
5. 面向长辈，用口语、短句，不用术语；建议要能在家里做到。
6. 如果 facts 为空，headline 写明「近段时间记录平稳」，attribution 说明记录偏少、建议继续规律测量。`;

/** 送进模型的精简事实（不传原始记录，避免上下文爆炸与隐私扩散） */
function buildFacts(report: HealthTrendReport) {
  return report.insights.slice(0, 6).map((insight) => ({
    id: insight.id,
    kind: insight.kind,
    level: insight.level,
    title: insight.title,
    detail: insight.detail,
    evidence: insight.evidence.slice(0, 3)
  }));
}

function safeText(text: string, max: number): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

/** 规则兜底叙述：完全由洞察拼装，可解释、可复现 */
export function rulesNarrative(
  report: HealthTrendReport,
  fallbackReason?: string
): HealthNarrative {
  const top = report.insights[0];
  const suggestions: HealthSuggestion[] = report.insights
    .slice(0, 3)
    .map((insight) => ({ text: insight.action, cites: [insight.id] }));
  const headline = top
    ? safeText(top.title, 40)
    : `近 ${report.windowDays} 天记录平稳`;
  const attribution = top
    ? safeText(report.insights.slice(0, 2).map((item) => item.detail).join(" "), 200)
    : safeText(
        `近 ${report.windowDays} 天共 ${report.vitalsCount} 次体征记录、${report.dueCount} 次用药打卡，没有发现明显异常趋势。`,
        200
      );
  return {
    source: "rules",
    model: RULES_LABEL,
    headline,
    attribution,
    suggestions: suggestions.length
      ? suggestions
      : [{ text: "继续按平时的时间量血压、按时吃药，把记录留着复诊时给医生看。", cites: [] }],
    cautions: ["这是基于打卡记录的趋势分析，不构成诊断。", "不要自己调整药量，有异常先联系医生或家人。"],
    ...(fallbackReason ? { fallbackReason } : {})
  };
}

/**
 * 校验模型输出：剔除不在事实清单里的 cites；
 * cites 全部非法的建议直接丢弃，避免"看起来有依据其实没有"。
 */
/** schema.parse 的输出类型；cites/cautions 带 default，取用时按可选处理更稳妥 */
type RawNarrative = {
  headline: string;
  attribution: string;
  suggestions: Array<{ text: string; cites?: string[] | undefined }>;
  cautions?: string[] | undefined;
};

function validateNarrative(
  raw: RawNarrative,
  report: HealthTrendReport
): { narrative: HealthNarrative; droppedSuggestions: number } {
  const allowed = new Set(report.insights.map((insight: HealthInsight) => insight.id));
  let dropped = 0;
  const suggestions: HealthSuggestion[] = [];
  for (const item of raw.suggestions) {
    const cites = (item.cites ?? []).filter((id) => allowed.has(id));
    if (cites.length === 0) {
      dropped += 1;
      continue;
    }
    suggestions.push({ text: safeText(item.text, 80), cites });
  }
  return {
    narrative: {
      source: "model",
      model: MODEL_LABEL,
      headline: safeText(raw.headline, 40),
      attribution: safeText(raw.attribution, 200),
      suggestions,
      cautions: (raw.cautions ?? []).map((text) => safeText(text, 80)).filter(Boolean)
    },
    droppedSuggestions: dropped
  };
}

export type InterpretOptions = {
  timeoutMs?: number;
  temperature?: number;
};

/**
 * 规则事实 → 模型解读。任何异常都降级为规则叙述，永不抛错。
 */
export async function interpretHealthTrend(
  router: ModelRouter | undefined,
  report: HealthTrendReport,
  options: InterpretOptions = {}
): Promise<HealthNarrative> {
  if (!router) return rulesNarrative(report, "model_not_configured");
  if (router.mode === "mock") return rulesNarrative(report, "model_mock_mode");

  const facts = buildFacts(report);
  try {
    const raw = await router.chatJSON({
      task: "health_narrative",
      schema: NarrativeSchema,
      temperature: options.temperature ?? 0.3,
      maxTokens: 600,
      timeoutMs: options.timeoutMs ?? 12_000,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: JSON.stringify({
            windowDays: report.windowDays,
            vitalsCount: report.vitalsCount,
            adherencePct: report.adherencePct,
            dueCount: report.dueCount,
            loggedCount: report.loggedCount,
            facts
          })
        }
      ]
    });
    const { narrative, droppedSuggestions } = validateNarrative(raw, report);
    if (narrative.suggestions.length === 0) {
      // 模型给的建议全都没有依据 → 用规则建议补位，但仍标注 model 归因
      const fallback = rulesNarrative(report, "model_cites_invalid");
      return {
        ...fallback,
        attribution: narrative.attribution || fallback.attribution,
        headline: narrative.headline || fallback.headline,
        fallbackReason: "model_cites_invalid"
      };
    }
    return droppedSuggestions > 0
      ? { ...narrative, fallbackReason: `dropped_${droppedSuggestions}_unverified_suggestions` }
      : narrative;
  } catch (err) {
    const reason =
      err instanceof Error ? safeText(`${err.name}:${err.message}`, 120) : "unknown_model_error";
    return rulesNarrative(report, reason);
  }
}
