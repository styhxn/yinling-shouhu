import { describe, expect, it } from "vitest";
import { loadConfig } from "../../config.js";
import { testConfig } from "../../testUtils.js";
import { createSmsSender, isSmsConfigured, signSmsPayload } from "./sms.js";

function makeConfig(overrides: Record<string, unknown> = {}) {
  return loadConfig(testConfig(overrides));
}

const smsOverrides = {
  sms: {
    provider: "webhook",
    webhookUrl: "https://sms.example.test/send",
    webhookToken: "test-token",
    signName: "银龄守护",
    templateCode: "SMS_001",
    timeoutMs: 1000
  }
};

describe("isSmsConfigured", () => {
  it("默认未配置时返回 false", () => {
    expect(isSmsConfigured(makeConfig())).toBe(false);
  });

  it("provider 与 webhookUrl 齐全时返回 true", () => {
    expect(isSmsConfigured(makeConfig(smsOverrides))).toBe(true);
  });

  it("provider 不是 webhook 时视为未配置", () => {
    expect(
      isSmsConfigured(makeConfig({ sms: { ...smsOverrides.sms, provider: "unknown" } }))
    ).toBe(false);
  });
});

describe("createSmsSender", () => {
  it("未配置时直接返回 sms_not_configured，不发起请求", async () => {
    let calls = 0;
    const fetchStub = (async () => {
      calls += 1;
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;

    const result = await createSmsSender(makeConfig(), fetchStub)("13800001234", "123456");
    expect(result).toEqual({ ok: false, error: "sms_not_configured" });
    expect(calls).toBe(0);
  });

  it("按约定 POST 手机与验证码，并带上 HMAC 签名", async () => {
    let captured: { url: string; init: RequestInit } | null = null;
    const fetchStub = (async (url: string | URL | Request, init?: RequestInit) => {
      captured = { url: String(url), init: init ?? {} };
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;

    const config = makeConfig(smsOverrides);
    const result = await createSmsSender(config, fetchStub)("13800001234", "654321");
    expect(result).toEqual({ ok: true, provider: "webhook" });

    const body = String(captured!.init.body);
    const parsed = JSON.parse(body);
    expect(parsed.phone).toBe("13800001234");
    expect(parsed.code).toBe("654321");
    expect(parsed.signName).toBe("银龄守护");
    expect(parsed.templateCode).toBe("SMS_001");
    expect(typeof parsed.ts).toBe("number");
    expect(typeof parsed.nonce).toBe("string");

    const headers = captured!.init.headers as Record<string, string>;
    expect(headers["x-yl-signature"]).toBe(signSmsPayload(body, "test-token"));
    expect(captured!.url).toBe("https://sms.example.test/send");
  });

  it("未配置 token 时不发送签名头", async () => {
    let headers: Record<string, string> = {};
    const fetchStub = (async (_url: string | URL | Request, init?: RequestInit) => {
      headers = (init?.headers ?? {}) as Record<string, string>;
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;

    const config = makeConfig({
      sms: { ...smsOverrides.sms, webhookToken: "" }
    });
    await createSmsSender(config, fetchStub)("13800001234", "111111");
    expect(headers["x-yl-signature"]).toBeUndefined();
  });

  it("网关返回非 2xx 时报告失败", async () => {
    const fetchStub = (async () => new Response(null, { status: 500 })) as unknown as typeof fetch;
    const result = await createSmsSender(makeConfig(smsOverrides), fetchStub)("13800001234", "111111");
    expect(result).toEqual({ ok: false, error: "sms_http_500" });
  });

  it("网络异常时归为 sms_unreachable，不泄漏底层错误", async () => {
    const fetchStub = (async () => {
      throw new Error("connection refused with sensitive host");
    }) as unknown as typeof fetch;
    const result = await createSmsSender(makeConfig(smsOverrides), fetchStub)("13800001234", "111111");
    expect(result).toEqual({ ok: false, error: "sms_unreachable" });
  });
});
