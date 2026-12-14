import { describe, expect, it } from "vitest";
import { createServer } from "./server.js";
import { cookieFrom, testConfig } from "./testUtils.js";

/** 角色边界：家人视角的聚合视图不允许长辈会话读取。 */
describe("role boundary", () => {
  async function login(server: Awaited<ReturnType<typeof createServer>>, role: "elder" | "family") {
    const res = await server.inject({ method: "POST", url: "/api/auth/demo-login", payload: { role } });
    return cookieFrom(res.headers);
  }

  it("blocks elders from family-only aggregate endpoints", async () => {
    const server = await createServer({ config: testConfig() });
    const elderCookie = await login(server, "elder");

    for (const url of ["/api/family/actions", "/api/care/mood"]) {
      const res = await server.inject({ method: "GET", url, headers: { cookie: elderCookie } });
      expect(res.statusCode, url).toBe(403);
    }
    await server.close();
  });

  it("allows family members to read the same endpoints", async () => {
    const server = await createServer({ config: testConfig() });
    const familyCookie = await login(server, "family");

    for (const url of ["/api/family/actions", "/api/care/mood"]) {
      const res = await server.inject({ method: "GET", url, headers: { cookie: familyCookie } });
      expect(res.statusCode, url).toBe(200);
    }
    await server.close();
  });

  it("rejects anonymous callers with 401", async () => {
    const server = await createServer({ config: testConfig() });
    for (const url of ["/api/family/actions", "/api/care/mood"]) {
      const res = await server.inject({ method: "GET", url });
      expect(res.statusCode, url).toBe(401);
    }
    await server.close();
  });
});
