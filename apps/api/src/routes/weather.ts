import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireAuth } from "../services/auth/rbac.js";

const QuerySchema = z.object({
  location: z.string().min(1).max(60).optional()
});

export const weatherRoutes: FastifyPluginAsync = async (server) => {
  // 只读天气，供 MCP 与外部助手复用。服务层按「高德 → Open-Meteo 免密钥真实数据 → 演示数据」三级降级。
  server.get("/today", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = QuerySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    const location = parsed.data.location?.trim() || "南京";
    return { ok: true, weather: await server.weather.getToday(location) };
  });
};
