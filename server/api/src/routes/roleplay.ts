import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { resolveElderId } from "../services/auth/elder.js";
import { requireAuth } from "../services/auth/rbac.js";
import { createRoleplayService } from "../services/safety/roleplay.js";
import { createAntiFraudGrowthService } from "../services/safety/antiFraudGrowth.js";
import { forgeScenario } from "../services/safety/scenarioForge.js";

const StartSchema = z.object({ scenarioId: z.string().min(1).max(40) });
const TurnSchema = z.object({ text: z.string().min(1).max(1000) });
const IdParamsSchema = z.object({ id: z.string().min(1).max(80) });

export const roleplayRoutes: FastifyPluginAsync = async (server) => {
  const roleplay = createRoleplayService(server.db, server.modelRouter);
  const growth = createAntiFraudGrowthService(server.db);

  server.get("/scenarios", { preHandler: requireAuth }, async () => {
    return { items: roleplay.scenarios() };
  });

  /** 反诈能力画像：六维雷达、历史趋势、弱项推荐、引文逐字回查。 */
  server.get("/profile", { preHandler: requireAuth }, async (req, reply) => {
    const elderId = await resolveElderId(req);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    return { ok: true, profile: await growth.profile(elderId) };
  });

  /** 不传 scenarioId 时自动选最该练的剧本。 */
  server.get("/recommend", { preHandler: requireAuth }, async (req, reply) => {
    const elderId = await resolveElderId(req);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    const profile = await growth.profile(elderId);
    const scenario = roleplay.scenarios().find((item) => item.id === profile.recommendedScenarioId);
    return {
      ok: true,
      scenarioId: profile.recommendedScenarioId,
      scenario,
      reason: profile.recommendedReason,
      /** 支持 start 时传 "generated" 让模型现生成个性化剧本 */
      supportsGenerated: true,
      profile
    };
  });

  server.post("/start", { preHandler: requireAuth }, async (req, reply) => {
    const parsed = StartSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    try {
      let scenarioId = parsed.data.scenarioId;
      let recommendedReason: string | undefined;
      if (scenarioId === "recommended") {
        const profile = await growth.profile(elderId);
        scenarioId = profile.recommendedScenarioId;
        recommendedReason = profile.recommendedReason;
      }
      if (scenarioId === "generated") {
        // 模型按六维画像现生成剧本；模型不可用则回退内置推荐剧本并如实标注来源
        const profile = await growth.profile(elderId);
        const forged = await forgeScenario(server.modelRouter, profile);
        return {
          ok: true,
          ...(await roleplay.start(elderId, forged.scenario.id, forged.scenario)),
          forged: {
            source: forged.source,
            model: forged.model,
            rationale: forged.rationale,
            weakestDimension: forged.weakestDimension,
            ...(forged.fallbackReason ? { fallbackReason: forged.fallbackReason } : {})
          }
        };
      }
      return {
        ok: true,
        ...(await roleplay.start(elderId, scenarioId)),
        ...(recommendedReason ? { recommendedReason } : {})
      };
    } catch {
      return reply.code(404).send({ error: "not_found" });
    }
  });

  server.post("/:id/turn", { preHandler: requireAuth }, async (req, reply) => {
    const params = IdParamsSchema.safeParse(req.params);
    const body = TurnSchema.safeParse(req.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    try {
      return { ok: true, ...(await roleplay.turn(params.data.id, elderId, body.data.text.trim())) };
    } catch (err) {
      const code = err instanceof Error ? err.message : "failed";
      if (code === "not_found") return reply.code(404).send({ error: "not_found" });
      if (code === "roleplay_closed") return reply.code(409).send({ error: "roleplay_closed" });
      return reply.code(400).send({ error: "invalid_request" });
    }
  });

  server.post("/:id/end", { preHandler: requireAuth }, async (req, reply) => {
    const params = IdParamsSchema.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_body" });
    const elderId = await resolveElderId(req);
    if (!elderId) return reply.code(403).send({ error: "forbidden" });
    try {
      return { ok: true, ...(await roleplay.end(params.data.id, elderId)) };
    } catch {
      return reply.code(404).send({ error: "not_found" });
    }
  });
};
