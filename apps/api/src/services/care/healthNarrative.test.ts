import { describe, expect, it } from "vitest";
import { analyzeHealthTrend } from "./healthTrend.js";
import { interpretHealthTrend, rulesNarrative } from "./healthNarrative.js";
import type { ModelRouter } from "../llm/types.js";
import type { DbVitalRecord } from "../../store/db.js";

const NOW = new Date("2026-12-10T12:00:00Z").getTime();
const DAY = 24 * 60 * 60 * 1000;

function vital(id: string, daysAgo: number, systolic: number): DbVitalRecord {
  return { id, elderId: "e1", systolic, diastolic: null, glucose: null, ts: NOW - daysAgo * DAY, source: "demo" };
}

/** 造一份一定有洞察的报告：连续 5 次收缩压偏高 */
function outlierReport() {
  return analyzeHealthTrend(
    [
      vital("v1", 5, 158),
      vital("v2", 4, 162),
      vital("v3", 3, 155),
      vital("v4", 2, 160),
      vital("v5", 1, 159)
    ],
    [],
    NOW
  );
}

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

describe("health narrative", () => {
  it("falls back to rules when the router is absent", async () => {
    const report = outlierReport();
    const narrative = await interpretHealthTrend(undefined, report);
    expect(narrative.source).toBe("rules");
    expect(narrative.fallbackReason).toBe("model_not_configured");
    expect(narrative.suggestions[0]?.cites).toEqual(["vital_outlier_systolic"]);
  });

  it("falls back to rules in mock mode so fake model text never reaches users", async () => {
    const narrative = await interpretHealthTrend(
      fakeRouter({ mode: "mock", chatJSON: async () => ({ headline: "假的", attribution: "假的", suggestions: [] }) }),
      outlierReport()
    );
    expect(narrative.source).toBe("rules");
    expect(narrative.fallbackReason).toBe("model_mock_mode");
  });

  it("keeps model output when every suggestion cites a real insight", async () => {
    const narrative = await interpretHealthTrend(
      fakeRouter({
        mode: "live",
        chatJSON: async () => ({
          headline: "最近血压偏高",
          attribution: "可能与最近天气转凉、测量时间不固定有关。",
          suggestions: [
            { text: "每天固定时间量一次血压，记在本子上。", cites: ["vital_outlier_systolic"] }
          ],
          cautions: ["不要自己加药。"]
        })
      }),
      outlierReport()
    );
    expect(narrative.source).toBe("model");
    expect(narrative.suggestions).toHaveLength(1);
    expect(narrative.suggestions[0]?.cites).toEqual(["vital_outlier_systolic"]);
  });

  it("drops suggestions without valid cites and keeps the rest", async () => {
    const narrative = await interpretHealthTrend(
      fakeRouter({
        mode: "live",
        chatJSON: async () => ({
          headline: "最近血压偏高",
          attribution: "可能与天气有关。",
          suggestions: [
            { text: "编造的建议", cites: ["not_exists"] },
            { text: "每天固定时间量一次血压。", cites: ["vital_outlier_systolic"] }
          ],
          cautions: []
        })
      }),
      outlierReport()
    );
    expect(narrative.source).toBe("model");
    expect(narrative.suggestions).toHaveLength(1);
    expect(narrative.fallbackReason).toContain("dropped_1");
  });

  it("returns rule suggestions when every model suggestion is unverifiable", async () => {
    const report = outlierReport();
    const narrative = await interpretHealthTrend(
      fakeRouter({
        mode: "live",
        chatJSON: async () => ({
          headline: "最近血压偏高",
          attribution: "天气变冷。",
          suggestions: [{ text: "不光依据的建议", cites: ["fake_id"] }],
          cautions: []
        })
      }),
      report
    );
    expect(narrative.source).toBe("rules");
    expect(narrative.fallbackReason).toBe("model_cites_invalid");
    expect(narrative.suggestions[0]?.cites[0]).toBe(
      rulesNarrative(report).suggestions[0]?.cites[0]
    );
  });

  it("falls back to rules when the model call throws", async () => {
    const narrative = await interpretHealthTrend(
      fakeRouter({
        mode: "live",
        chatJSON: async () => {
          throw new Error("401 invalid api key");
        }
      }),
      outlierReport()
    );
    expect(narrative.source).toBe("rules");
    expect(narrative.fallbackReason).toContain("401");
  });
});
