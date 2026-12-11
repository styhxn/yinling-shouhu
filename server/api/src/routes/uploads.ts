import type { FastifyPluginAsync } from "fastify";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { canAccessElder, requireAuth } from "../services/auth/rbac.js";

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);
const KINDS = new Set(["avatar", "memory", "medication", "scam", "poster", "audio"]);
const IdParams = z.object({ id: z.string().min(1).max(80) });

export const uploadRoutes: FastifyPluginAsync = async (server) => {
  server.post("/", { preHandler: requireAuth }, async (req, reply) => {
    const file = await req.file();
    if (!file) {
      return reply.code(400).send({ error: "invalid_body", message: "请选择文件" });
    }
    if (!ALLOWED.has(file.mimetype)) {
      return reply.code(415).send({ error: "unsupported_media_type", message: "仅支持 JPG/PNG/WebP" });
    }

    const buffer = await file.toBuffer();
    if (buffer.byteLength > 10 * 1024 * 1024) {
      return reply.code(413).send({ error: "payload_too_large", message: "图片不能超过 10MB" });
    }

    const meta = await sharp(buffer).metadata().catch(() => null);
    if (!meta?.width || !meta?.height) {
      return reply.code(400).send({ error: "invalid_body", message: "图片无法识别" });
    }
    if (meta.width > 12_000 || meta.height > 12_000) {
      return reply.code(400).send({ error: "invalid_body", message: "图片尺寸过大" });
    }

    const normalized = await sharp(buffer)
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
    const outMeta = await sharp(normalized).metadata();

    const id = `up_${crypto.randomUUID()}`;
    const filename = `${id}.webp`;
    await fs.mkdir(server.config.uploadsDir, { recursive: true });
    await fs.writeFile(path.join(server.config.uploadsDir, filename), normalized);

    const kindField = (file.fields as any)?.kind;
    const rawKind = typeof kindField?.value === "string" ? kindField.value : "scam";
    const kind = KINDS.has(rawKind) ? rawKind : "scam";
    const sha256 = crypto.createHash("sha256").update(normalized).digest("hex");
    const user = req.user!;

    const upload = await server.db.uploads.create({
      id,
      ownerUserId: user.userId,
      elderId: user.elderId ?? null,
      kind,
      path: filename,
      mime: "image/webp",
      size: normalized.byteLength,
      width: outMeta.width ?? null,
      height: outMeta.height ?? null,
      sha256
    });

    return {
      upload: {
        id: upload.id,
        // 上传内容只通过带鉴权的接口读取，不再暴露在公开静态目录。
        url: `/api/uploads/${upload.id}`,
        mime: upload.mime,
        width: upload.width,
        height: upload.height,
        size: upload.size
      }
    };
  });

  server.get("/:id", { preHandler: requireAuth }, async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_body" });
    const upload = await server.db.uploads.getById(params.data.id);
    if (!upload) return reply.code(404).send({ error: "not_found" });
    const user = req.user!;
    const allowed =
      user.role === "admin" ||
      upload.ownerUserId === user.userId ||
      (upload.elderId ? await canAccessElder(req, upload.elderId) : false);
    if (!allowed) return reply.code(403).send({ error: "forbidden" });
    let buffer: Buffer;
    try {
      buffer = await fs.readFile(path.join(server.config.uploadsDir, upload.path));
    } catch {
      return reply.code(404).send({ error: "not_found" });
    }
    return reply
      .header("cache-control", "private, max-age=3600")
      .header("x-content-type-options", "nosniff")
      .type(upload.mime)
      .send(buffer);
  });
};
