import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "./server.js";
import { cookieFrom, testConfig } from "./testUtils.js";
import { detectMood } from "./services/care/mood.js";

const ELDER_ID = "e_li";
let server: Awaited<ReturnType<typeof createServer>>;
let familyCookie: string;

beforeAll(async () => {
  server = await createServer({ config: testConfig() });
  const family = await server.inject({
    method: "POST",
    url: "/api/auth/demo-login",
    payload: { role: "family" }
  });
  expect(family.statusCode).toBe(200);
  familyCookie = cookieFrom(family.headers);
});

afterAll(async () => {
  await server.close();
});

describe("mood detection (local rules)", () => {
  it("is steady for neutral or empty text", () => {
    expect(detectMood("").mood).toBe("steady");
    expect(detectMood("今天星期几").mood).toBe("steady");
  });

  it("detects low mood from plain language", () => {
    const result = detectMood("我一个人住，心里空落落的，晚上还睡不着");
    expect(result.mood).toBe("low");
    expect(result.score).toBeLessThan(0);
    expect(result.cues.length).toBeGreaterThan(0);
  });

  it("handles negation in uplifting words", () => {
    // "不开心" 应判为低落，而不是因为含"开心"判为愉快。
    expect(detectMood("我今天不开心").mood).toBe("low");
    expect(detectMood("我没什么精神").mood).toBe("low");
  });

  it("detects upbeat mood", () => {
    const result = detectMood("今天走了两圈，挺好，睡得也香");
    expect(result.mood).toBe("upbeat");
    expect(result.score).toBeGreaterThan(0);
  });

  it("records help signals as cues", () => {
    const result = detectMood("刚才有个陌生电话让我转钱");
    expect(result.cues.some((cue) => cue.startsWith("求助:"))).toBe(true);
  });
});

describe("mood service and routes", () => {
  it("records signals and summarizes trend", async () => {
    const now = Date.now();
    await server.mood.record(ELDER_ID, "一个人待着，孤单，睡不着", { createdAt: now - 1000 });
    await server.mood.record(ELDER_ID, "心里堵得慌，没劲", { createdAt: now - 2000 });
    await server.mood.record(ELDER_ID, "挺好，开心", { createdAt: now - 3000 });
    const summary = await server.mood.summary(ELDER_ID, 7, now);
    expect(summary.signals).toBeGreaterThanOrEqual(3);
    expect(summary.lowRatio).toBeGreaterThan(0);
    expect(summary.suggestContact).toBe(true);
    expect(summary.note.length).toBeGreaterThan(0);
  });

  it("does not record a signal for steady text", async () => {
    const before = await server.db.moodSignals.countSince(ELDER_ID, 0);
    const result = await server.mood.record(ELDER_ID, "今天星期三");
    expect(result).toBeNull();
    const after = await server.db.moodSignals.countSince(ELDER_ID, 0);
    expect(after).toBe(before);
  });

  it("exposes mood summary to family", async () => {
    const res = await server.inject({
      method: "GET",
      url: "/api/care/mood?days=7",
      headers: { cookie: familyCookie }
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as any;
    expect(body.ok).toBe(true);
    expect(["low", "steady", "upbeat"]).toContain(body.summary.mood);
    expect(typeof body.summary.note).toBe("string");
  });

  it("requires authentication", async () => {
    const res = await server.inject({ method: "GET", url: "/api/care/mood" });
    expect(res.statusCode).toBe(401);
  });
});
