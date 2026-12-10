import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { resolveElderId } from "../services/auth/elder.js";
import { requireAuth } from "../services/auth/rbac.js";
import { createHealthTrendService } from "../services/care/healthTrend.js";

const QuerySchema = z.object({
  elderId: z.string().max(80).optional(),
  windowDays: z.coerce.number().int().min(7).max(90).optional()
});

export const careRoutes: FastifyPluginAsync = async (server) => {
  const healthTrend = createHealthTrendService(server.db);

  server.get("/health-trend", { preHandler: requireAuth }, async (req, reply) => {
    const query = QuerySchema.safeParse(req.query);
    if (!query.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req, query.data.elderId);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    const report = await healthTrend.getReport(
      elderId,
      query.data.windowDays ?? 30
    );
    return { ok: true, report };
  });
};
