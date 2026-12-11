import { describe, expect, it } from "vitest";
import { buildGrowthProfile } from "./services/safety/antiFraudGrowth.js";
import type { DbRoleplaySession } from "./store/db.js";

const NOW = new Date("2026-12-10T12:00:00Z").getTime();

function session(
  id: string,
  daysAgo: number,
  scores: Record<string, number>,
  elderReplies: string[],
  scenarioId = "fake_police"
): DbRoleplaySession {
  const dimensions = [
    { name: "识别", score: scores["识别"] ?? 60, evidence: "这是骗子" },
    { name: "拒绝", score: scores["拒绝"] ?? 60, evidence: "我不转账" },
    { name: "求证", score: scores["求证"] ?? 60, evidence: "你是谁" },
    { name: "求助", score: scores["求助"] ?? 60, evidence: "我打给家人" },
    { name: "情绪", score: scores["情绪"] ?? 60, evidence: "我不着急" },
    { name: "复盘", score: scores["复盘"] ?? 60, evidence: "我先挂断" }
  ];
  const total = Math.round(
    dimensions.reduce((sum, item) => sum + item.score, 0) / dimensions.length
  );
  return {
    id,
    elderId: "e1",
    scenarioId,
    status: "completed",
    turn: 5,
    maxTurns: 5,
    messages: [
      { role: "scammer", text: "把钱转到安全账户", ts: NOW - daysAgo * DAY },
      ...elderReplies.map((text) => ({ role: "elder" as const, text, ts: NOW - daysAgo * DAY }))
    ],
    report: { total, dimensions },
    createdAt: NOW - daysAgo * DAY,
    updatedAt: NOW - daysAgo * DAY
  };
}

const DAY = 24 * 60 * 60 * 1000;
const REPLIES = ["这是骗子，我不转账，你是谁？我打给家人核实。"];

describe("anti-fraud growth profile", () => {
  it("reports an empty profile without completed sessions", () => {
    const profile = buildGrowthProfile("e1", [], NOW);
    expect(profile.attempts).toBe(0);
    expect(profile.averageScore).toBeNull();
    expect(profile.recommendedScenarioId).toBe("fake_police");
    expect(profile.quoteFaithfulness.pct).toBe(100);
  });

  it("aggregates dimensions, computes delta and flags the weakest skill", () => {
    const profile = buildGrowthProfile(
      "e1",
      [
        session(
          "rp1",
          3,
          { 识别: 70, 拒绝: 70, 求证: 70, 求助: 70, 情绪: 70, 复盘: 70 },
          REPLIES
        ),
        session(
          "rp2",
          1,
          { 识别: 90, 拒绝: 80, 求证: 40, 求助: 85, 情绪: 75, 复盘: 70 },
          REPLIES,
          "fake_investment"
        )
      ],
      NOW
    );
    expect(profile.attempts).toBe(2);
    expect(profile.weakest?.name).toBe("求证");
    const qiuZheng = profile.dimensions.find((item) => item.name === "求证")!;
    expect(qiuZheng.trend).toBe("down");
    expect(qiuZheng.delta).toBe(-30);
    const shiBie = profile.dimensions.find((item) => item.name === "识别")!;
    expect(shiBie.trend).toBe("up");
    expect(profile.recommendedReason).toContain("求证");
    expect(profile.history.length).toBe(2);
    expect(profile.history[0]?.sessionId).toBe("rp2");
  });

  it("verifies evidence quotes against the elder's original words", () => {
    const profile = buildGrowthProfile(
      "e1",
      [session("rp1", 1, {}, ["这是骗子，我不转账，你是谁？我打给家人。我不着急，我先挂断。"])],
      NOW
    );
    expect(profile.quoteFaithfulness.checked).toBeGreaterThan(0);
    expect(profile.quoteFaithfulness.pct).toBe(100);
    expect(profile.quoteFaithfulness.unverified).toEqual([]);
  });

  it("marks fabricated evidence as unverified", () => {
    const fake = session("rp1", 1, {}, REPLIES);
    fake.report = {
      total: 60,
      dimensions: [{ name: "识别", score: 60, evidence: "长辈说自己已经报警并冻结了账户" }]
    };
    const profile = buildGrowthProfile("e1", [fake], NOW);
    expect(profile.quoteFaithfulness.pct).toBe(0);
    expect(profile.quoteFaithfulness.unverified).toContain("长辈说自己已经报警并冻结了账户");
  });

  it("ignores incomplete sessions", () => {
    const active = session("rp1", 1, {}, REPLIES);
    active.status = "active";
    const profile = buildGrowthProfile("e1", [active], NOW);
    expect(profile.attempts).toBe(0);
  });
});
