import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "./server.js";
import { cookieFrom, testConfig } from "./testUtils.js";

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

describe("family action suggestions", () => {
  it("returns actionable items with basis and href", async () => {
    const actions = await server.familyActions.list(ELDER_ID);
    expect(Array.isArray(actions)).toBe(true);
    expect(actions.length).toBeGreaterThan(0);
    expect(actions.length).toBeLessThanOrEqual(5);
    for (const action of actions) {
      expect(action.title.length).toBeGreaterThan(0);
      expect(action.basis.length).toBeGreaterThan(0);
      expect(action.href.startsWith("/family")).toBe(true);
      expect(action.actionLabel.length).toBeGreaterThan(0);
      expect(["now", "today", "later"]).toContain(action.priority);
    }
  });

  it("sorts urgent actions first", async () => {
    const actions = await server.familyActions.list(ELDER_ID);
    const rank = { now: 0, today: 1, later: 2 } as const;
    for (let i = 1; i < actions.length; i += 1) {
      expect(rank[actions[i - 1]!.priority]).toBeLessThanOrEqual(rank[actions[i]!.priority]);
    }
  });

  it("produces a sensible headline", async () => {
    const actions = await server.familyActions.list(ELDER_ID);
    const headline = server.familyActions.headline(actions);
    expect(headline).toContain("件");
  });

  it("exposes actions to family", async () => {
    const res = await server.inject({
      method: "GET",
      url: "/api/family/actions",
      headers: { cookie: familyCookie }
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as any;
    expect(body.ok).toBe(true);
    expect(Array.isArray(body.actions)).toBe(true);
    expect(typeof body.headline).toBe("string");
  });

  it("requires authentication", async () => {
    const res = await server.inject({ method: "GET", url: "/api/family/actions" });
    expect(res.statusCode).toBe(401);
  });
});
