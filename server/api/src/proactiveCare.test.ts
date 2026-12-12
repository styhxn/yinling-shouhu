import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "./server.js";
import { cookieFrom, testConfig } from "./testUtils.js";

let server: Awaited<ReturnType<typeof createServer>>;
let elderCookie: string;
let familyCookie: string;

const ELDER_ID = "e_li";

beforeAll(async () => {
  server = await createServer({ config: testConfig() });
  const elder = await server.inject({
    method: "POST",
    url: "/api/auth/demo-login",
    payload: { role: "elder" }
  });
  const family = await server.inject({
    method: "POST",
    url: "/api/auth/demo-login",
    payload: { role: "family" }
  });
  expect(elder.statusCode).toBe(200);
  expect(family.statusCode).toBe(200);
  elderCookie = cookieFrom(elder.headers);
  familyCookie = cookieFrom(family.headers);
});

afterAll(async () => {
  await server.close();
});

describe("proactive care service", () => {
  it("respects quiet hours across midnight", () => {
    expect(server.proactiveCare.isQuietHour(23, {
      elderId: ELDER_ID,
      enabled: true,
      quietFrom: 22,
      quietTo: 7,
      dailyLimit: 4,
      updatedAt: 0
    })).toBe(true);
    expect(server.proactiveCare.isQuietHour(3, {
      elderId: ELDER_ID,
      enabled: true,
      quietFrom: 22,
      quietTo: 7,
      dailyLimit: 4,
      updatedAt: 0
    })).toBe(true);
    expect(server.proactiveCare.isQuietHour(10, {
      elderId: ELDER_ID,
      enabled: true,
      quietFrom: 22,
      quietTo: 7,
      dailyLimit: 4,
      updatedAt: 0
    })).toBe(false);
  });

  it("generates a rule-based nudge and publishes it", async () => {
    const nudge = await server.proactiveCare.generateNow(ELDER_ID);
    expect(nudge).not.toBeNull();
    expect(nudge!.source).toBe("rules");
    expect(nudge!.content.length).toBeGreaterThan(0);
    expect(["greeting", "medication", "weather", "story", "family"]).toContain(nudge!.kind);
  });

  it("lists elder nudges for elders and family nudges for family", async () => {
    const elderRes = await server.inject({
      method: "GET",
      url: "/api/care/nudges",
      headers: { cookie: elderCookie }
    });
    expect(elderRes.statusCode).toBe(200);
    const elderBody = elderRes.json() as any;
    expect(elderBody.ok).toBe(true);
    expect(Array.isArray(elderBody.items)).toBe(true);
    expect(elderBody.items.every((item: any) => item.channel === "elder")).toBe(true);

    const familyRes = await server.inject({
      method: "GET",
      url: "/api/care/nudges",
      headers: { cookie: familyCookie }
    });
    expect(familyRes.statusCode).toBe(200);
    const familyBody = familyRes.json() as any;
    expect(familyBody.items.every((item: any) => item.channel === "family")).toBe(true);
  });

  it("toggles preferences and honours disabled state", async () => {
    const off = await server.inject({
      method: "PATCH",
      url: "/api/care/preferences",
      headers: { cookie: elderCookie },
      payload: { enabled: false, quietFrom: 22, quietTo: 7, dailyLimit: 4 }
    });
    expect(off.statusCode).toBe(200);
    expect((off.json() as any).preferences.enabled).toBe(false);

    const generated = await server.proactiveCare.generateNow(ELDER_ID);
    expect(generated).toBeNull();

    const on = await server.inject({
      method: "PATCH",
      url: "/api/care/preferences",
      headers: { cookie: elderCookie },
      payload: { enabled: true, quietFrom: 22, quietTo: 7, dailyLimit: 4 }
    });
    expect(on.statusCode).toBe(200);
  });

  it("marks a nudge as read", async () => {
    const nudge = await server.proactiveCare.generateNow(ELDER_ID, "story");
    expect(nudge).not.toBeNull();
    const res = await server.inject({
      method: "POST",
      url: `/api/care/nudges/${nudge!.id}/read`,
      headers: { cookie: elderCookie }
    });
    expect(res.statusCode).toBe(200);
    const saved = await server.db.careNudges.getById(nudge!.id);
    expect(saved?.read).toBe(true);
  });

  it("requires authentication", async () => {
    const res = await server.inject({ method: "GET", url: "/api/care/nudges" });
    expect(res.statusCode).toBe(401);
  });
});
