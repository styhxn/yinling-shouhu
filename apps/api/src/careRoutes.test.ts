import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "./server.js";
import { cookieFrom, testConfig } from "./testUtils.js";

let server: Awaited<ReturnType<typeof createServer>>;
let elderCookie: string;

beforeAll(async () => {
  server = await createServer({ config: testConfig() });
  const login = await server.inject({
    method: "POST",
    url: "/api/auth/demo-login",
    payload: { role: "elder" }
  });
  if (login.statusCode !== 200) {
    throw new Error(`demo-login failed: ${login.statusCode} ${login.body}`);
  }
  elderCookie = cookieFrom(login.headers);
});

afterAll(async () => {
  await server.close();
});

describe("care and anti-fraud growth routes", () => {
  it("returns a health trend report with rule engine", async () => {
    const response = await server.inject({
      method: "GET",
      url: "/api/care/health-trend?windowDays=30",
      headers: { cookie: elderCookie }
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as any;
    expect(body.ok).toBe(true);
    expect(body.report.engine).toBe("rules");
    expect(Array.isArray(body.report.insights)).toBe(true);
    expect(body.report.windowDays).toBe(30);
  });

  it("rejects an invalid window", async () => {
    const response = await server.inject({
      method: "GET",
      url: "/api/care/health-trend?windowDays=2",
      headers: { cookie: elderCookie }
    });
    expect(response.statusCode).toBe(400);
  });

  it("returns an anti-fraud growth profile", async () => {
    const response = await server.inject({
      method: "GET",
      url: "/api/safety/roleplay/profile",
      headers: { cookie: elderCookie }
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as any;
    expect(body.ok).toBe(true);
    expect(body.profile.engine).toBe("rules");
    expect(Array.isArray(body.profile.dimensions)).toBe(true);
    expect(body.profile.dimensions.length).toBe(6);
  });

  it("recommends a scenario for targeted retraining", async () => {
    const response = await server.inject({
      method: "GET",
      url: "/api/safety/roleplay/recommend",
      headers: { cookie: elderCookie }
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as any;
    expect(body.ok).toBe(true);
    expect(["fake_police", "fake_investment", "fake_health"]).toContain(body.scenarioId);
    expect(body.reason.length).toBeGreaterThan(0);
  });

  it("requires authentication", async () => {
    const response = await server.inject({
      method: "GET",
      url: "/api/care/health-trend"
    });
    expect(response.statusCode).toBe(401);
  });

  it("attaches a rule-backed narrative when no real model is configured", async () => {
    const response = await server.inject({
      method: "GET",
      url: "/api/care/health-trend",
      headers: { cookie: elderCookie }
    });
    const body = response.json() as any;
    expect(body.narrative).toBeDefined();
    expect(body.narrative.source).toBe("rules");
    expect(body.narrative.fallbackReason).toBe("model_mock_mode");
    expect(body.narrative.suggestions.length).toBeGreaterThan(0);
    expect(body.narrative.cautions.length).toBeGreaterThan(0);
  });

  it("skips the narrative when narrative=0 is passed", async () => {
    const response = await server.inject({
      method: "GET",
      url: "/api/care/health-trend?narrative=0",
      headers: { cookie: elderCookie }
    });
    const body = response.json() as any;
    expect(body.narrative).toBeUndefined();
    expect(body.report.engine).toBe("rules");
  });

  it("starts a generated drill and falls back to a builtin script without a model", async () => {
    const response = await server.inject({
      method: "POST",
      url: "/api/safety/roleplay/start",
      headers: { cookie: elderCookie },
      payload: { scenarioId: "generated" }
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as any;
    expect(body.ok).toBe(true);
    expect(body.sessionId).toBeTruthy();
    expect(body.forged.source).toBe("rules");
    expect(body.forged.fallbackReason).toBe("model_mock_mode");
    expect(body.scenario.id).toBeTruthy();
    expect(body.message.length).toBeGreaterThan(0);
  });
});
