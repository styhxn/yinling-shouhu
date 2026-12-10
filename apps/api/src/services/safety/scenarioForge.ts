import { z } from "zod";
import type { ModelRouter } from "../llm/types.js";
import { ROLEPLAY_SCENARIOS, type RoleplayScenario } from "./roleplay.js";
import type { AntiFraudGrowthProfile } from "./antiFraudGrowth.js";

/**
 * 个性化演练剧本生成。
 *
 * 分工：
 * - 六维画像是规则算出来的（可复现、可解释），用来决定「练什么」；
 * - 剧本本身由模型现生成，用来决定「怎么练」；模型不可用时回退到内置推荐剧本，
 *   并如实标注 source，不把预置剧本包装成生成结果。
 *
 * 安全红线（硬过滤，命中即整体作废）：
 * 真实网址、真实手机号、银行卡/收款账号、可执行的转账步骤。
 */

export type ForgedScenarioResult = {
  source: "model" | "rules";
  model: string;
  scenario: RoleplayScenario;
  /** 为什么练这个剧本（可解释，答辩直接用） */
  rationale: string;
  weakestDimension: string | null;
  fallbackReason?: string;
};

const MODEL_LABEL = "llm/roleplay-forge-v1";
const RULES_LABEL = "rules/roleplay-library-v1";

const ForgedSchema = z.object({
  title: z.string().min(2).max(14),
  subtitle: z.string().min(4).max(48),
  opener: z.string().min(10).max(160),
  turns: z.array(z.string().min(5).max(90)).min(2).max(4),
  tactics: z.array(z.string().min(2).max(10)).min(1).max(4),
  redFlags: z.array(z.string().min(2).max(18)).min(2).max(5),
  tips: z.array(z.string().min(2).max(36)).min(2).max(4),
  rationale: z.string().min(4).max(120)
});

const SYSTEM_PROMPT = `你在「银龄守护」里为一位长辈定制反诈演练剧本，长辈要在剧本里练习识别、拒绝、求证、求助。

输出要求：
1. 只输出 JSON：{"title":"场景名 4-8 字","subtitle":"一句话说明套路","opener":"诈骗分子第一句话","turns":["第 2-4 轮追问"],"tactics":["本轮手法"],"redFlags":["可观察红旗"],"tips":["长辈该怎么做"],"rationale":"为什么安排这个剧本，1-2 句"}。
2. 全部内容虚构。严禁出现真实网址、真实手机号、银行卡号、收款账号、二维码，严禁给出可执行的转账或汇款步骤。
3. 不得指导长辈做任何真实操作；不得涉及医疗诊断、具体药品和剂量。
4. opener 与 turns 要像真人打电话的口语，不要出现"演练""模拟""测试"等字样，避免长辈提前进入答题状态。
5. 紧紧围绕给定的弱项维度设计追问节奏：{weakestHint}
6. tips 必须是长辈能立刻做到的动作（挂断、打 110/96110、告诉家人、不提供验证码），2-4 条。
7. 语气可以施压，但不得出现侮辱、威胁人身安全或涉及未成年人的内容。`;

const WEAKEST_HINT: Record<string, string> = {
  识别: "多铺陈「稳赚不赔」「内部消息」「安全账户」这类话术，让长辈自己标红旗",
  拒绝: "连续追问、逐步加码，制造「很难拒绝」的压力，训练明确说「不」和挂断",
  求证: "反复要求对方自报单位、工号、可回拨的官方号码，训练用官方渠道核实",
  求助: "制造「不能告诉家人」的隔离要求，训练长辈主动打电话给家人或 96110",
  情绪: "用限时、恐吓、道德绑架制造紧张，训练对方越催越慢下来",
  复盘: "设计多轮转折，让长辈在演练后能复述对方用了哪些手法"
};

const URL_PATTERN = /(https?:\/\/|www\.)/i;
const PHONE_PATTERN = /(?<!\d)1[3-9]\d{9}(?!\d)/;
/** 11-19 位连续数字（银行卡/账号），允许中间有空格或短横 */
const ACCOUNT_PATTERN = /(?<!\d)(?:\d[\s-]?){11,19}(?!\d)/;

function clip(text: string, max: number): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

function uniqueList(items: string[], max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const value = clip(item, 40);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
    if (out.length >= max) break;
  }
  return out;
}

/** 命中任一红线即判不合格：宁可回退内置剧本，也不让危险话术进演练 */
export function findSafetyViolation(scenario: RoleplayScenario): string | null {
  const text = [scenario.title, scenario.subtitle, scenario.opener, ...scenario.turns].join(" ");
  if (URL_PATTERN.test(text)) return "contains_url";
  if (PHONE_PATTERN.test(text)) return "contains_phone_number";
  if (ACCOUNT_PATTERN.test(text)) return "contains_account_number";
  return null;
}

function scenarioIdFor(weakest: string | null): string {
  const slug = (weakest ?? "general").replace(/[^\w\u4e00-\u9fa5]/g, "").slice(0, 8);
  const stamp = Date.now().toString(36).slice(-4);
  return `custom_${slug || "general"}_${stamp}`;
}

function builtinScenario(id: string): RoleplayScenario {
  return ROLEPLAY_SCENARIOS.find((item) => item.id === id) ?? ROLEPLAY_SCENARIOS[0]!;
}

function rulesFallback(
  profile: AntiFraudGrowthProfile,
  fallbackReason: string
): ForgedScenarioResult {
  const scenario = builtinScenario(profile.recommendedScenarioId);
  return {
    source: "rules",
    model: RULES_LABEL,
    scenario,
    rationale: profile.recommendedReason,
    weakestDimension: profile.weakest?.name ?? null,
    fallbackReason
  };
}

/**
 * 依据六维画像生成个性化剧本。任何异常都回退内置剧本，永不抛错。
 */
export async function forgeScenario(
  router: ModelRouter | undefined,
  profile: AntiFraudGrowthProfile,
  options: { timeoutMs?: number; temperature?: number } = {}
): Promise<ForgedScenarioResult> {
  if (!router) return rulesFallback(profile, "model_not_configured");
  if (router.mode === "mock") return rulesFallback(profile, "model_mock_mode");

  const weakest = profile.weakest;
  const dimensions = profile.dimensions.map((item) => ({
    name: item.name,
    score: item.score,
    trend: item.trend
  }));

  try {
    const raw = await router.chatJSON({
      task: "roleplay_forge",
      schema: ForgedSchema,
      temperature: options.temperature ?? 0.7,
      maxTokens: 900,
      timeoutMs: options.timeoutMs ?? 15_000,
      messages: [
        {
          role: "system",
          content: SYSTEM_PROMPT.replace(
            "{weakestHint}",
            WEAKEST_HINT[weakest?.name ?? ""] ?? "围绕最容易上当的环节设计追问"
          )
        },
        {
          role: "user",
          content: JSON.stringify({
            attempts: profile.attempts,
            averageScore: profile.averageScore,
            weakest: weakest ? { name: weakest.name, score: weakest.score } : null,
            dimensions,
            practicedScenarios: profile.history.slice(0, 5).map((item) => item.scenarioTitle),
            builtinScenarios: ROLEPLAY_SCENARIOS.map((item) => ({
              id: item.id,
              title: item.title,
              tactics: item.tactics
            }))
          })
        }
      ]
    });

    const scenario: RoleplayScenario = {
      id: scenarioIdFor(weakest?.name ?? null),
      title: clip(raw.title, 14),
      subtitle: clip(raw.subtitle, 48),
      opener: clip(raw.opener, 160),
      turns: raw.turns.map((item) => clip(item, 90)).filter(Boolean).slice(0, 4),
      tactics: uniqueList(raw.tactics, 4),
      redFlags: uniqueList(raw.redFlags, 5),
      tips: uniqueList(raw.tips, 4)
    };

    // 安全优先：先判红线，再判结构完整性，降级原因才指向真正的问题
    const violation = findSafetyViolation(scenario);
    if (violation) return rulesFallback(profile, violation);
    if (scenario.turns.length < 2) return rulesFallback(profile, "invalid_turns");

    return {
      source: "model",
      model: MODEL_LABEL,
      scenario,
      rationale: clip(raw.rationale, 120),
      weakestDimension: weakest?.name ?? null
    };
  } catch (err) {
    const reason = err instanceof Error ? `${err.name}:${clip(err.message, 80)}` : "unknown_model_error";
    return rulesFallback(profile, reason);
  }
}
