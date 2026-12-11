import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "./server.js";
import { createMaintenance } from "./services/maintenance.js";
import { createSessionToken } from "./services/auth/session.js";
import { cookieFrom, testConfig } from "./testUtils.js";

let server: Awaited<ReturnType<typeof createServer>>;
let elderCookie: string;
let familyCookie: string;
let institutionCookie: string;

async function login(role: string): Promise<string> {
  const res = await server.inject({
    method: "POST",
    url: "/api/auth/demo-login",
    payload: { role }
  });
  expect(res.statusCode).toBe(200);
  return cookieFrom(res.headers);
}

beforeAll(async () => {
  server = await createServer({ config: testConfig() });
  elderCookie = await login("elder");
  familyCookie = await login("family");
  // 机构账号不能走演示免密登录，直接签发会话令牌来验证越权拦截。
  institutionCookie = `${server.config.cookieName}=${createSessionToken(
    { userId: "u_inst", role: "institution" },
    server.config.sessionSecret,
    60_000
  )}`;
});

afterAll(async () => {
  await server.close();
});

describe("vitals closed loop", () => {
  it("records a blood-pressure and glucose reading for the elder", async () => {
    const created = await server.inject({
      method: "POST",
      url: "/api/health/vitals",
      headers: { cookie: elderCookie },
      payload: { systolic: 138, diastolic: 86, glucose: 7.1 }
    });
    expect(created.statusCode).toBe(200);
    const record = (created.json() as any).record;
    expect(record.elderId).toBe("e_li");
    expect(record.systolic).toBe(138);

    const list = await server.inject({
      method: "GET",
      url: "/api/health/vitals",
      headers: { cookie: elderCookie }
    });
    expect(list.statusCode).toBe(200);
    const body = list.json() as any;
    expect(body.latest.id).toBe(record.id);
    expect(body.items.some((item: any) => item.id === record.id)).toBe(true);
  });

  it("rejects incomplete or impossible readings", async () => {
    const cases: Array<Record<string, number>> = [
      { diastolic: 80 },
      { systolic: 120, glucose: 5.4 },
      { systolic: 80, diastolic: 120 },
      { systolic: 400, diastolic: 60 }
    ];
    for (const payload of cases) {
      const res = await server.inject({
        method: "POST",
        url: "/api/health/vitals",
        headers: { cookie: elderCookie },
        payload
      });
      expect(res.statusCode).toBe(400);
    }
  });

  it("lets a bound family member record for the elder", async () => {
    const res = await server.inject({
      method: "POST",
      url: "/api/health/vitals",
      headers: { cookie: familyCookie },
      payload: { elderId: "e_li", systolic: 126, diastolic: 78 }
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).record.source).toBe("manual");

    const denied = await server.inject({
      method: "POST",
      url: "/api/health/vitals",
      headers: { cookie: institutionCookie },
      payload: { elderId: "e_li", systolic: 126, diastolic: 78 }
    });
    expect(denied.statusCode).toBe(403);
  });
});

describe("family care settings", () => {
  it("creates, edits and removes a medication for the bound elder", async () => {
    const created = await server.inject({
      method: "POST",
      url: "/api/medications",
      headers: { cookie: familyCookie },
      payload: {
        elderId: "e_li",
        name: "阿托伐他汀",
        spec: "20mg",
        dosage: "1片，睡前",
        schedule: [{ time: "21:30" }]
      }
    });
    expect(created.statusCode).toBe(200);
    const medication = (created.json() as any).medication;
    expect(medication.elderId).toBe("e_li");

    const patched = await server.inject({
      method: "PATCH",
      url: `/api/medications/${medication.id}`,
      headers: { cookie: familyCookie },
      payload: { schedule: [{ time: "21:30" }, { time: "09:00" }], notes: "复查后调整" }
    });
    expect(patched.statusCode).toBe(200);
    expect((patched.json() as any).medication.schedule).toHaveLength(2);

    const removed = await server.inject({
      method: "DELETE",
      url: `/api/medications/${medication.id}`,
      headers: { cookie: familyCookie }
    });
    expect(removed.statusCode).toBe(200);

    const list = await server.inject({
      method: "GET",
      url: "/api/medications",
      headers: { cookie: familyCookie }
    });
    expect((list.json() as any).items.some((item: any) => item.id === medication.id)).toBe(false);
  });

  it("keeps a single log per dose slot and reports capped adherence", async () => {
    const created = await server.inject({
      method: "POST",
      url: "/api/medications",
      headers: { cookie: familyCookie },
      payload: {
        elderId: "e_li",
        name: "维生素D",
        schedule: [{ time: "10:00" }]
      }
    });
    const medication = (created.json() as any).medication;

    for (const status of ["taken", "skipped", "taken"]) {
      const res = await server.inject({
        method: "POST",
        url: "/api/medications/log",
        headers: { cookie: elderCookie },
        payload: { medicationId: medication.id, status, time: "10:00" }
      });
      expect(res.statusCode).toBe(200);
    }

    const list = await server.inject({
      method: "GET",
      url: "/api/medications",
      headers: { cookie: familyCookie }
    });
    const body = list.json() as any;
    const logs = (body.logs as any[]).filter((log) => log.medicationId === medication.id);
    expect(logs).toHaveLength(1);
    expect(logs[0].status).toBe("taken");
    expect(body.adherencePct).toBeLessThanOrEqual(100);

    await server.inject({
      method: "DELETE",
      url: `/api/medications/${medication.id}`,
      headers: { cookie: familyCookie }
    });
  });

  it("stores geofence centres as [lng, lat] and skips paused areas", async () => {
    // 演示种子里的“家附近”会干扰越界断言，先暂停它。
    const seeded = await server.inject({
      method: "GET",
      url: "/api/safety/geofence",
      headers: { cookie: familyCookie }
    });
    for (const fence of (seeded.json() as any).items as Array<{ id: string }>) {
      await server.inject({
        method: "PATCH",
        url: `/api/safety/geofence/${fence.id}`,
        headers: { cookie: familyCookie },
        payload: { active: false }
      });
    }

    const created = await server.inject({
      method: "POST",
      url: "/api/safety/geofence",
      headers: { cookie: familyCookie },
      payload: {
        elderId: "e_li",
        name: "儿子家",
        shape: { type: "circle", center: [118.79, 32.05], radius: 500 },
        notifyOn: ["exit", "enter"]
      }
    });
    expect(created.statusCode).toBe(200);
    const fence = (created.json() as any).geofence;
    expect(fence.shape.center).toEqual([118.79, 32.05]);

    const swapped = await server.inject({
      method: "POST",
      url: "/api/safety/geofence",
      headers: { cookie: familyCookie },
      payload: {
        elderId: "e_li",
        name: "填反了",
        shape: { type: "circle", center: [32.05, 118.79], radius: 500 }
      }
    });
    expect(swapped.statusCode).toBe(400);

    const paused = await server.inject({
      method: "PATCH",
      url: `/api/safety/geofence/${fence.id}`,
      headers: { cookie: familyCookie },
      payload: { active: false }
    });
    expect(paused.statusCode).toBe(200);

    const active = await server.inject({
      method: "GET",
      url: "/api/safety/geofence",
      headers: { cookie: familyCookie }
    });
    expect((active.json() as any).items.some((item: any) => item.id === fence.id)).toBe(false);

    const all = await server.inject({
      method: "GET",
      url: "/api/safety/geofence?all=1",
      headers: { cookie: familyCookie }
    });
    expect((all.json() as any).items.some((item: any) => item.id === fence.id)).toBe(true);

    const farAway = { lat: 31.23, lng: 121.47, source: "demo" };
    const whilePaused = await server.inject({
      method: "POST",
      url: "/api/safety/location",
      headers: { cookie: elderCookie },
      payload: farAway
    });
    expect(whilePaused.statusCode).toBe(200);
    expect((whilePaused.json() as any).alerts).toHaveLength(0);

    await server.inject({
      method: "PATCH",
      url: `/api/safety/geofence/${fence.id}`,
      headers: { cookie: familyCookie },
      payload: { active: true }
    });
    const whileActive = await server.inject({
      method: "POST",
      url: "/api/safety/location",
      headers: { cookie: elderCookie },
      payload: farAway
    });
    const alerts = (whileActive.json() as any).alerts as any[];
    expect(alerts).toHaveLength(1);
    expect(alerts[0].payload.geofenceId).toBe(fence.id);

    const backHome = await server.inject({
      method: "POST",
      url: "/api/safety/location",
      headers: { cookie: elderCookie },
      payload: { lat: 32.05, lng: 118.79, source: "demo" }
    });
    const enterAlerts = (backHome.json() as any).alerts as any[];
    expect(enterAlerts).toHaveLength(1);
    expect(enterAlerts[0].type).toBe("geofence.enter");
    expect(enterAlerts[0].level).toBe("info");

    const stillHome = await server.inject({
      method: "POST",
      url: "/api/safety/location",
      headers: { cookie: elderCookie },
      payload: { lat: 32.05, lng: 118.79, source: "demo" }
    });
    expect((stillHome.json() as any).alerts).toHaveLength(0);

    await server.inject({
      method: "DELETE",
      url: `/api/safety/geofence/${fence.id}`,
      headers: { cookie: familyCookie }
    });
  });
});

describe("private uploads", () => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64"
  );

  function multipart(
    kind: string,
    file: { content: Buffer; mime: string; name?: string } = { content: png, mime: "image/png" }
  ): { payload: Buffer; contentType: string } {
    const boundary = "----yinlingtest";
    const head = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="kind"\r\n\r\n${kind}\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name ?? "p.png"}"\r\nContent-Type: ${file.mime}\r\n\r\n`
    );
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
    return {
      payload: Buffer.concat([head, file.content, tail]),
      contentType: `multipart/form-data; boundary=${boundary}`
    };
  }

  it("serves an upload only to its owner, the bound family, or an admin", async () => {
    const form = multipart("memory");
    const uploaded = await server.inject({
      method: "POST",
      url: "/api/uploads",
      headers: { cookie: elderCookie, "content-type": form.contentType },
      payload: form.payload
    });
    expect(uploaded.statusCode).toBe(200);
    const upload = (uploaded.json() as any).upload;
    expect(upload.url).toBe(`/api/uploads/${upload.id}`);

    const own = await server.inject({
      method: "GET",
      url: upload.url,
      headers: { cookie: elderCookie }
    });
    expect(own.statusCode).toBe(200);
    expect(own.headers["cache-control"]).toContain("private");

    const byFamily = await server.inject({
      method: "GET",
      url: upload.url,
      headers: { cookie: familyCookie }
    });
    expect(byFamily.statusCode).toBe(200);

    const byStranger = await server.inject({
      method: "GET",
      url: upload.url,
      headers: { cookie: institutionCookie }
    });
    expect(byStranger.statusCode).toBe(403);

    const anonymous = await server.inject({ method: "GET", url: upload.url });
    expect(anonymous.statusCode).toBe(401);
  });

  it("rejects disallowed file types and normalises unknown kinds", async () => {
    const svg = multipart("memory", {
      content: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>'),
      mime: "image/svg+xml",
      name: "pic.svg"
    });
    const rejected = await server.inject({
      method: "POST",
      url: "/api/uploads",
      headers: { cookie: elderCookie, "content-type": svg.contentType },
      payload: svg.payload
    });
    expect(rejected.statusCode).toBe(415);

    const form = multipart("evil");
    const uploaded = await server.inject({
      method: "POST",
      url: "/api/uploads",
      headers: { cookie: elderCookie, "content-type": form.contentType },
      payload: form.payload
    });
    expect(uploaded.statusCode).toBe(200);
    const upload = (uploaded.json() as any).upload;
    expect(upload.url).toBe(`/api/uploads/${upload.id}`);
    expect((await server.db.uploads.getById(upload.id))?.kind).toBe("scam");
  });

  it("prunes expired uploads but keeps files still referenced by care data", async () => {
    async function uploadPng(): Promise<{ id: string; path: string }> {
      const form = multipart("memory");
      const res = await server.inject({
        method: "POST",
        url: "/api/uploads",
        headers: { cookie: elderCookie, "content-type": form.contentType },
        payload: form.payload
      });
      expect(res.statusCode).toBe(200);
      const upload = (res.json() as any).upload;
      const row = await server.db.uploads.getById(upload.id);
      return { id: upload.id as string, path: String(row?.path) };
    }

    const kept = await uploadPng();
    const stale = await uploadPng();
    await server.db.memories.create({
      elderId: "e_li",
      title: "河边捉鱼的夏天",
      transcript: "答：夏天常和邻居下河捉鱼。",
      photoIds: [kept.id]
    });

    const maintenance = createMaintenance(server.db, {
      ...server.config,
      retention: { ...server.config.retention, uploadDays: -1 }
    });
    const result = await maintenance.prune();

    expect(result.uploads).toBeGreaterThanOrEqual(1);
    expect(await server.db.uploads.getById(kept.id)).toBeTruthy();
    expect(await server.db.uploads.getById(stale.id)).toBeNull();
    await expect(fs.access(path.join(server.config.uploadsDir, stale.path))).rejects.toBeTruthy();
    await expect(fs.access(path.join(server.config.uploadsDir, kept.path))).resolves.toBeUndefined();
  });
});

describe("weather for MCP", () => {
  it("serves the documented payload to logged-in callers only", async () => {
    const anonymous = await server.inject({ method: "GET", url: "/api/weather/today?location=南京" });
    expect(anonymous.statusCode).toBe(401);

    const res = await server.inject({
      method: "GET",
      url: "/api/weather/today?location=南京",
      headers: { cookie: elderCookie }
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as any;
    expect(body.ok).toBe(true);
    expect(typeof body.weather.summary).toBe("string");
    expect(["amap", "demo"]).toContain(body.weather.source);
  });
});

describe("cooling-off expiry", () => {
  it("refuses to continue a cooling-off that already ran out", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const created = await server.inject({
        method: "POST",
        url: "/api/safety/cooling-off",
        headers: { cookie: elderCookie },
        payload: { amount: 8800, counterparty: "客服" }
      });
      expect(created.statusCode).toBe(200);
      const coolingOffId = (created.json() as any).coolingOff.id;

      vi.advanceTimersByTime(61_000);

      const late = await server.inject({
        method: "POST",
        url: `/api/safety/cooling-off/${coolingOffId}/respond`,
        headers: { cookie: elderCookie },
        payload: { action: "continue" }
      });
      expect(late.statusCode).toBe(409);
      expect((late.json() as any).error).toBe("expired");
      expect((await server.db.coolingOffs.get(coolingOffId))?.status).toBe("expired");
    } finally {
      vi.useRealTimers();
    }
  });
});
