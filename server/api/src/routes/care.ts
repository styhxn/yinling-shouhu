import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { resolveElderId } from "../services/auth/elder.js";
import { requireAuth, requireRole } from "../services/auth/rbac.js";
import { createHealthTrendService } from "../services/care/healthTrend.js";

const QuerySchema = z.object({
  elderId: z.string().max(80).optional(),
  windowDays: z.coerce.number().int().min(7).max(90).optional(),
  /** narrative=0 时只返回规则事实，跳过模型解读（省调用、方便对照演示） */
  narrative: z.enum(["0", "1"]).optional()
});

const NudgeListSchema = z.object({
  elderId: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

const NudgeReadSchema = z.object({ id: z.string().min(1).max(100) });

const PreferenceSchema = z.object({
  elderId: z.string().max(80).optional(),
  enabled: z.boolean(),
  quietFrom: z.number().int().min(0).max(23),
  quietTo: z.number().int().min(0).max(23),
  dailyLimit: z.number().int().min(1).max(12)
});

const GenerateSchema = z.object({
  elderId: z.string().max(80).optional(),
  kind: z.enum(["greeting", "medication", "weather", "story", "idle", "family"]).optional()
});

const MoodQuerySchema = z.object({
  elderId: z.string().max(80).optional(),
  days: z.coerce.number().int().min(1).max(30).optional()
});

export const careRoutes: FastifyPluginAsync = async (server) => {
  const healthTrend = createHealthTrendService(server.db, server.modelRouter);

  server.get("/health-trend", { preHandler: requireAuth }, async (req, reply) => {
    const query = QuerySchema.safeParse(req.query);
    if (!query.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req, query.data.elderId);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    const windowDays = query.data.windowDays ?? 30;
    if (query.data.narrative === "0") {
      return { ok: true, report: await healthTrend.getReport(elderId, windowDays) };
    }
    return { ok: true, ...(await healthTrend.getReportWithNarrative(elderId, windowDays)) };
  });

  // ---- 主动关怀 -------------------------------------------------------------

  server.get("/nudges", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = NudgeListSchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req, parsed.data.elderId);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    const items = await server.db.careNudges.listByElder(elderId, parsed.data.limit ?? 30);
    // 长辈端只看发给自己的，家人端只看生活简报；互不串台。
    const channel = req.user?.role === "family" ? "family" : "elder";
    return {
      ok: true,
      items: items.filter((item) => item.channel === channel),
      unread: await server.db.careNudges.unreadCount(elderId)
    };
  });

  server.post("/nudges/:id/read", { preHandler: requireAuth }, async (req, reply) => {
    const params = NudgeReadSchema.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    const ok = await server.db.careNudges.markRead(params.data.id, elderId);
    if (!ok) return reply.code(404).send({ error: "not_found" });
    return { ok: true };
  });

  server.post("/nudges/read-all", { preHandler: requireAuth }, async (req, reply) => {
    const elderId = await resolveElderId(req);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    const changed = await server.db.careNudges.markAllRead(elderId);
    return { ok: true, changed };
  });

  server.get("/preferences", { preHandler: requireAuth }, async (req, reply) => {
    const elderId = await resolveElderId(req);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    return { ok: true, preferences: await server.db.carePreferences.get(elderId) };
  });

  server.patch("/preferences", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = PreferenceSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req, parsed.data.elderId);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    const { elderId: _ignored, ...patch } = parsed.data;
    const preferences = await server.db.carePreferences.upsert({ elderId, ...patch });
    return { ok: true, preferences };
  });

  /** 手动生成一条关怀，供演示与联调；遵守总开关与每日上限。 */
  server.post("/nudges/generate", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = GenerateSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req, parsed.data.elderId);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    const nudge = await server.proactiveCare.generateNow(elderId, parsed.data.kind);
    if (!nudge) {
      return reply.code(409).send({ error: "care_unavailable", message: "今日关怀已达上限或已关闭" });
    }
    return { ok: true, nudge };
  });

  /** 情绪趋势：只给家人端看，措辞克制，不下任何诊断。 */
  server.get("/mood", { preHandler: requireRole("family") }, async (req, reply) => {
    const parsed = MoodQuerySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req, parsed.data.elderId);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    return {
      ok: true,
      summary: await server.mood.summary(elderId, parsed.data.days ?? 7)
    };
  });
};
