import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { resolveElderId } from "../services/auth/elder.js";
import { requireAuth } from "../services/auth/rbac.js";
import { createHealthTrendService } from "../services/care/healthTrend.js";

const QuerySchema = z.object({
  elderId: z.string().max(80).optional(),
  windowDays: z.coerce.number().int().min(7).max(90).optional(),
  /** narrative=0 时只返回规则事实，跳过模型解读（省调用、方便对照演示） */
  narrative: z.enum(["0", "1"]).optional()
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
};
