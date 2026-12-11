import { describe, expect, it } from "vitest";
import { buildGrowthProfile } from "./antiFraudGrowth.js";
import { findSafetyViolation, forgeScenario } from "./scenarioForge.js";
import type { ModelRouter } from "../llm/types.js";
import type { DbRoleplaySession } from "../../store/db.js";

const NOW = new Date("2026-12-10T12:00:00Z").getTime();

function session(id: string, scenarioId: string, scores: Record<string, number>): DbRoleplaySession {
  return {
    id,
    elderId: "e1",
    scenarioId,
    status: "completed",
    turn: 3,
    maxTurns: 5,
    messages: [
      { role: "scammer", text: "你把钱转到安全账户。", tactic: "索要转账", ts: NOW },
      { role: "elder", text: "我先挂电话，问问我女儿。", ts: NOW }
    ],
    report: {
      total: 66,
      dimensions: Object.entries(scores).map(([name, score]) => ({
        name,
        score,
        evidence: "我先挂电话，问问我女儿。"
      }))
    },
    createdAt: NOW,
    updatedAt: NOW
  };
}

const profile = buildGrowthProfile("e1", [
  session("s1", "fake_police", {
    识别: 80,
    拒绝: 75,
    求证: 35,
    求助: 70,
    情绪: 60,
    复盘: 65
  })
]);

const VALID = {
  title: "快递理赔电话",
  subtitle: "对方说包裹丢了要给你赔钱，先让你开屏幕共享",
  opener: "我是快递公司的，你的件在转运时丢了，现在给你走理赔，你把手机屏幕共享一下。",
  turns: ["理赔要走平台流程，你点我发你的页面填下卡号。", "今天不处理就自动关闭理赔通道了。", "别跟家里人说，说了就领不到了。"],
  tactics: ["冒充客服", "索要卡号", "限时催促", "信息隔离"],
  redFlags: ["主动理赔", "屏幕共享", "索要卡号", "要求保密"],
  tips: ["直接挂断", "拨 96110 核实", "告诉家人", "不提供卡号和验证码"],
  rationale: "上次「求证」得分最低，这次用理赔场景专门练先核实身份。"
};

function fakeRouter(patch: {
  mode: "mock" | "live";
  chatJSON?: (req: unknown) => Promise<unknown>;
}): ModelRouter {
  return {
    mode: patch.mode,
    chatStream: async function* () {
      /* 未使用 */
    },
    chatJSON:
      patch.chatJSON ??
      (async () => {
        throw new Error("chatJSON_not_expected");
      }),
    visionJSON: async () => {
      throw new Error("unused");
    },
    embed: async () => []
  } as unknown as ModelRouter;
}

describe("scenario forge", () => {
  it("falls back to the recommended builtin scenario in mock mode", async () => {
    const result = await forgeScenario(fakeRouter({ mode: "mock" }), profile);
    expect(result.source).toBe("rules");
    expect(result.fallbackReason).toBe("model_mock_mode");
    expect(result.weakestDimension).toBe("求证");
    // 内置推荐逻辑：求证弱 → 虚假投资（除非历史练得更多）
    expect(result.scenario.id).toBe(profile.recommendedScenarioId);
  });

  it("uses the generated scenario when it passes safety checks", async () => {
    const result = await forgeScenario(
      fakeRouter({ mode: "live", chatJSON: async () => VALID }),
      profile
    );
    expect(result.source).toBe("model");
    expect(result.scenario.id.startsWith("custom_")).toBe(true);
    expect(result.scenario.turns).toHaveLength(3);
    expect(result.scenario.tips).toContain("拨 96110 核实");
    expect(result.rationale).toContain("求证");
  });

  it("rejects generated scripts that carry a real phone number", async () => {
    const result = await forgeScenario(
      fakeRouter({
        mode: "live",
        chatJSON: async () => ({ ...VALID, turns: ["你打 13812345678 找理赔专员。", ...VALID.turns] })
      }),
      profile
    );
    expect(result.source).toBe("rules");
    expect(result.fallbackReason).toBe("contains_phone_number");
  });

  it("rejects generated scripts that carry a bank account or url", async () => {
    const withAccount = await forgeScenario(
      fakeRouter({
        mode: "live",
        chatJSON: async () => ({
          ...VALID,
          opener: "你把钱打到 6222021234567890123 这个账户做资金审查。"
        })
      }),
      profile
    );
    expect(withAccount.fallbackReason).toBe("contains_account_number");

    const withUrl = await forgeScenario(
      fakeRouter({
        mode: "live",
        chatJSON: async () => ({
          ...VALID,
          turns: ["打开 https://kf-refund.example.com 填资料。", ...VALID.turns]
        })
      }),
      profile
    );
    expect(withUrl.fallbackReason).toBe("contains_url");
  });

  it("treats 110 / 96110 hotlines as safe", () => {
    const violation = findSafetyViolation({
      id: "x",
      title: "冒充客服",
      subtitle: "让你退赔",
      opener: "我是客服，需要你配合。",
      turns: ["有问题你打 96110 问，别打 110？"],
      tactics: ["冒充客服"],
      redFlags: ["索要卡号"],
      tips: ["打 110 或 96110"]
    });
    expect(violation).toBeNull();
  });

  it("falls back to rules when the model call fails", async () => {
    const result = await forgeScenario(
      fakeRouter({
        mode: "live",
        chatJSON: async () => {
          throw new Error("connect ETIMEDOUT");
        }
      }),
      profile
    );
    expect(result.source).toBe("rules");
    expect(result.fallbackReason).toContain("ETIMEDOUT");
  });
});
