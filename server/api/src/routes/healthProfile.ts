import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { resolveElderId } from "../services/auth/elder.js";
import { requireAuth } from "../services/auth/rbac.js";

const ProfileBodySchema = z.object({
  conditions: z.array(z.string().min(1).max(30)).max(12),
  allergies: z.array(z.string().min(1).max(30)).max(12),
  dietNotes: z.string().max(200).nullable().optional(),
  homeAddress: z.string().max(200).nullable().optional()
});

const QuerySchema = z.object({ elderId: z.string().max(80).optional() });

const VitalBodySchema = z
  .object({
    elderId: z.string().max(80).optional(),
    systolic: z.number().int().min(50).max(260).optional(),
    diastolic: z.number().int().min(30).max(160).optional(),
    glucose: z.number().min(1).max(40).optional()
  })
  .superRefine((value, ctx) => {
    if (typeof value.systolic !== "number" && typeof value.glucose !== "number") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "请至少填写血压或血糖" });
    }
    if (
      (typeof value.systolic === "number" && typeof value.diastolic !== "number") ||
      (typeof value.diastolic === "number" && typeof value.systolic !== "number")
    ) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "血压需要同时填写高压和低压" });
    }
    if (typeof value.systolic === "number" && typeof value.diastolic === "number" && value.diastolic >= value.systolic) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "低压应低于高压" });
    }
  });

export const healthProfileRoutes: FastifyPluginAsync = async (server) => {
  server.get("/profile", { preHandler: requireAuth }, async (req, reply) => {
    const query = QuerySchema.safeParse(req.query);
    if (!query.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req, query.data.elderId);
    if (!elderId) return reply.code(403).send({ error: "forbidden", message: "请先绑定长辈" });
    const profile = await server.db.healthProfiles.getByElder(elderId);
    return {
      ok: true,
      profile: profile ?? {
        elderId,
        conditions: [],
        allergies: [],
        dietNotes: null,
        homeAddress: null,
        updatedAt: 0
      }
    };
  });

  server.put("/profile", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = ProfileBodySchema.safeParse(req.body);
    const query = QuerySchema.safeParse(req.query);
    if (!parsed.success || !query.success) {
      return reply.code(400).send({ error: "invalid_body", message: "健康档案格式不正确" });
    }
    const elderId = await resolveElderId(req, query.data.elderId);
    if (!elderId) return reply.code(403).send({ error: "forbidden", message: "请先绑定长辈" });

    const profile = await server.db.healthProfiles.upsert({
      elderId,
      conditions: parsed.data.conditions.map((item) => item.trim()).filter(Boolean),
      allergies: parsed.data.allergies.map((item) => item.trim()).filter(Boolean),
      dietNotes: parsed.data.dietNotes?.trim() || null,
      homeAddress: parsed.data.homeAddress?.trim() || null
    });
    await server.invalidateElderCaches(elderId);
    await server.db.auditLogs.insert({
      userId: req.user!.userId,
      action: "health.profile.update",
      targetType: "elder",
      targetId: elderId,
      meta: {
        conditions: profile.conditions,
        allergies: profile.allergies
      },
      ip: req.ip
    });
    return { ok: true, profile };
  });

  server.get("/vitals", { preHandler: requireAuth }, async (req, reply) => {
    const query = QuerySchema.safeParse(req.query);
    if (!query.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req, query.data.elderId);
    if (!elderId) return reply.code(403).send({ error: "forbidden", message: "请先绑定长辈" });
    const to = Date.now();
    const from = to - 30 * 24 * 60 * 60 * 1000;
    const items = await server.db.vitals.listByElder(elderId, from, to, 60);
    return { ok: true, items, latest: items[0] ?? null };
  });

  server.post("/vitals", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = VitalBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "invalid_body",
        message: parsed.error.issues[0]?.message ?? "健康记录格式不正确"
      });
    }
    const elderId = await resolveElderId(req, parsed.data.elderId);
    if (!elderId) return reply.code(403).send({ error: "forbidden", message: "请先绑定长辈" });
    const record = await server.db.vitals.create({
      elderId,
      systolic: parsed.data.systolic ?? null,
      diastolic: parsed.data.diastolic ?? null,
      glucose: parsed.data.glucose ?? null,
      source: "manual"
    });
    await server.invalidateElderCaches(elderId);
    await server.db.auditLogs.insert({
      userId: req.user!.userId,
      action: "health.vitals.create",
      targetType: "elder",
      targetId: elderId,
      meta: { hasBp: typeof parsed.data.systolic === "number", hasGlucose: typeof parsed.data.glucose === "number" },
      ip: req.ip
    });
    return { ok: true, record };
  });
};
