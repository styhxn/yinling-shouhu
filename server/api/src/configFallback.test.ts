import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

// 备份并逐项恢复，避免污染同进程其它测试
const KEYS = [
  "QWEN_API_KEY",
  "QWEN_BASE_URL",
  "QWEN_MODEL",
  "LLM_FALLBACK_MODEL",
  "LLM_FALLBACK_BASE_URL",
  "LLM_FALLBACK_API_KEY",
  "LLM_BASE_URL",
  "LLM_API_KEY",
  "LLM_MODEL"
];
const saved = new Map(KEYS.map((k) => [k, process.env[k]]));

function clearModelEnv() {
  for (const k of KEYS) delete process.env[k];
}

afterEach(() => {
  clearModelEnv();
  for (const [k, v] of saved) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("备用模型配置", () => {
  it("未配置备用模型时不新增提供方，行为与既有配置一致", () => {
    clearModelEnv();
    process.env.QWEN_API_KEY = "k-main";
    process.env.QWEN_BASE_URL = "https://g.example/v1";
    process.env.QWEN_MODEL = "Main-1";
    const { llm } = loadConfig({ env: "test" });
    expect(llm.providers.map((p) => p.name)).toEqual(["qwen"]);
    expect(llm.providers[0]!.model).toBe("Main-1");
  });

  it("配置备用模型后追加到末尾，且未填接口/密钥时复用主模型配置", () => {
    clearModelEnv();
    process.env.QWEN_API_KEY = "k-main";
    process.env.QWEN_BASE_URL = "https://g.example/v1";
    process.env.QWEN_MODEL = "Main-1";
    process.env.LLM_FALLBACK_MODEL = "Backup-1";
    const { llm } = loadConfig({ env: "test" });
    expect(llm.providers.map((p) => p.name)).toEqual(["qwen", "fallback"]);
    expect(llm.providers[0]!.model).toBe("Main-1");
    expect(llm.providers[1]!.model).toBe("Backup-1");
    expect(llm.providers[1]!.baseUrl).toBe("https://g.example/v1");
    expect(llm.providers[1]!.apiKey).toBe("k-main");
  });

  it("备用模型可单独指定接口与密钥", () => {
    clearModelEnv();
    process.env.QWEN_API_KEY = "k-main";
    process.env.QWEN_BASE_URL = "https://g.example/v1";
    process.env.QWEN_MODEL = "Main-1";
    process.env.LLM_FALLBACK_MODEL = "Backup-1";
    process.env.LLM_FALLBACK_BASE_URL = "https://other.example/v1";
    process.env.LLM_FALLBACK_API_KEY = "k-backup";
    const { llm } = loadConfig({ env: "test" });
    const backup = llm.providers.find((p) => p.name === "fallback");
    expect(backup?.baseUrl).toBe("https://other.example/v1");
    expect(backup?.apiKey).toBe("k-backup");
  });
});
