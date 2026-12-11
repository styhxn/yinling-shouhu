import crypto from "node:crypto";
import type { AppConfig } from "../../config.js";

/**
 * 短信通道（可插拔）
 * -----------------------------------------------------------------------------
 * 演示模式使用固定验证码，不走这里。非演示模式若配置了 SMS_PROVIDER=webhook，
 * 就把验证码 POST 给自建/第三方短信网关；未配置时由路由返回 503，行为与之前一致。
 *
 * 协议（便于对接任意网关）：
 *   POST {SMS_WEBHOOK_URL}
 *   headers: content-type: application/json
 *            x-yl-signature: HMAC-SHA256(rawBody, SMS_WEBHOOK_TOKEN)   // 配置了 token 时
 *   body: { phone, code, signName, templateCode, ts, nonce }
 *   2xx 视为成功，其余一律按失败处理。
 *
 * 安全：验证码只出现在请求体里，不写日志、不回传前端、不外抛异常内容。
 */

export type SmsSendResult =
  | { ok: true; provider: string }
  | { ok: false; error: "sms_not_configured" | "sms_timeout" | "sms_unreachable" | string };

export type SmsSender = (phone: string, code: string) => Promise<SmsSendResult>;

export function isSmsConfigured(config: AppConfig): boolean {
  return config.sms.provider === "webhook" && config.sms.webhookUrl.length > 0;
}

export function signSmsPayload(rawBody: string, token: string): string {
  return crypto.createHmac("sha256", token).update(rawBody).digest("hex");
}

export function createSmsSender(
  config: AppConfig,
  fetchImpl: typeof fetch = globalThis.fetch
): SmsSender {
  return async (phone, code) => {
    if (!isSmsConfigured(config)) return { ok: false, error: "sms_not_configured" };

    const payload = {
      phone,
      code,
      signName: config.sms.signName,
      templateCode: config.sms.templateCode,
      ts: Date.now(),
      nonce: crypto.randomUUID()
    };
    const rawBody = JSON.stringify(payload);
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (config.sms.webhookToken) {
      headers["x-yl-signature"] = signSmsPayload(rawBody, config.sms.webhookToken);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.sms.timeoutMs);
    try {
      const res = await fetchImpl(config.sms.webhookUrl, {
        method: "POST",
        headers,
        body: rawBody,
        signal: controller.signal
      });
      if (!res.ok) return { ok: false, error: `sms_http_${res.status}` };
      return { ok: true, provider: "webhook" };
    } catch (err) {
      const aborted = err instanceof Error && err.name === "AbortError";
      return { ok: false, error: aborted ? "sms_timeout" : "sms_unreachable" };
    } finally {
      clearTimeout(timer);
    }
  };
}
