import path from "node:path";

export type LlmMode = "mock" | "live";

export type LlmProviderConfig = {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel?: string;
  embedModel?: string;
  /** false 时向兼容网关发送 enable_thinking:false，降低长辈对话延迟。 */
  thinking?: boolean;
};

export type AppConfig = {
  env: string;
  port: number;
  host: string;
  logLevel: string;
  appBaseUrl: string;
  dataDir: string;
  dbPath: string;
  db: {
    driver: "sqlite" | "mysql";
    url: string;
    poolMax: number;
    ssl: boolean;
  };
  publicDir: string;
  webDistDir: string;
  uploadsDir: string;
  demoMode: boolean;
  demoResetToken: string;
  cookieName: string;
  cookieSecure: boolean;
  sessionSecret: string;
  sessionTtlMs: number;
  masterKeyB64: string;
  amapWebKey: string;
  /** 无高德 Key 时是否允许访问免密钥的 Open-Meteo 公共天气接口。 */
  weatherPublicFallback: boolean;
  sms: {
    /** 目前支持通用 webhook；留空表示未配置，非演示模式返回 503。 */
    provider: string;
    webhookUrl: string;
    webhookToken: string;
    signName: string;
    templateCode: string;
    timeoutMs: number;
  };
  corsOrigins: string[];
  trustProxy: boolean;
  rateLimit: {
    enabled: boolean;
    windowMs: number;
    max: number;
    authMax: number;
    aiMax: number;
    uploadMax: number;
    locationMax: number;
  };
  retention: {
    locationDays: number;
    toolLogDays: number;
    auditDays: number;
    alertDays: number;
    posterDays: number;
    uploadDays: number;
  };
  llm: {
    mode: LlmMode;
    timeoutMs: number;
    maxRetries: number;
    providers: LlmProviderConfig[];
  };
};

export type ConfigOverrides = Partial<Omit<AppConfig, "llm" | "db">> & {
  llm?: Partial<AppConfig["llm"]>;
  db?: Partial<AppConfig["db"]>;
};

function env(name: string) {
  return (process.env[name] ?? "").trim();
}

function num(name: string, fallback: number) {
  const n = Number(env(name));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function bool(name: string, fallback: boolean) {
  const raw = env(name).toLowerCase();
  if (!raw) return fallback;
  return ["1", "true", "yes", "on"].includes(raw);
}

function csv(name: string) {
  return env(name)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function provider(input: {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel?: string;
  embedModel?: string;
  thinking?: boolean;
}): LlmProviderConfig | null {
  if (!input.baseUrl || !input.apiKey || !input.model) return null;
  return {
    name: input.name,
    baseUrl: input.baseUrl,
    apiKey: input.apiKey,
    model: input.model,
    ...(input.visionModel ? { visionModel: input.visionModel } : {}),
    ...(input.embedModel ? { embedModel: input.embedModel } : {}),
    ...(typeof input.thinking === "boolean" ? { thinking: input.thinking } : {})
  };
}

function gatherProviders(): LlmProviderConfig[] {
  const list = [
    provider({
      name: "custom",
      baseUrl: env("LLM_BASE_URL"),
      apiKey: env("LLM_API_KEY"),
      model: env("LLM_MODEL"),
      visionModel: env("LLM_VISION_MODEL"),
      embedModel: env("LLM_EMBED_MODEL")
    }),
    provider({
      name: "deepseek",
      baseUrl: env("DEEPSEEK_BASE_URL") || "https://api.deepseek.com",
      apiKey: env("DEEPSEEK_API_KEY"),
      model: env("DEEPSEEK_MODEL") || "deepseek-chat",
      visionModel: env("LLM_VISION_MODEL"),
      embedModel: env("LLM_EMBED_MODEL")
    }),
    provider({
      name: "qwen",
      baseUrl: env("QWEN_BASE_URL") || "https://dashscope.aliyuncs.com/compatible-mode/v1",
      apiKey: env("QWEN_API_KEY"),
      model: env("QWEN_MODEL") || "qwen-plus",
      visionModel: env("LLM_VISION_MODEL") || "qwen/qwen3-vl-plus",
      embedModel: env("LLM_EMBED_MODEL") || "text-embedding-v3",
      thinking: bool("QWEN_ENABLE_THINKING", false)
    }),
    provider({
      name: "doubao",
      baseUrl: env("ARK_BASE_URL"),
      apiKey: env("ARK_API_KEY"),
      model: env("ARK_MODEL"),
      visionModel: env("LLM_VISION_MODEL"),
      embedModel: env("LLM_EMBED_MODEL")
    }),
    // 通用备用模型：当主模型不可用时由 FallbackModelRouter 按顺序自动接管。
    // 与主模型共用视觉/向量配置；未配置时该位为空，不影响既有行为。
    provider({
      name: "fallback",
      baseUrl:
        env("LLM_FALLBACK_BASE_URL") ||
        env("QWEN_BASE_URL") ||
        env("LLM_BASE_URL"),
      apiKey: env("LLM_FALLBACK_API_KEY") || env("QWEN_API_KEY") || env("LLM_API_KEY"),
      model: env("LLM_FALLBACK_MODEL"),
      visionModel: env("LLM_VISION_MODEL"),
      embedModel: env("LLM_EMBED_MODEL")
    })
  ].filter((x): x is LlmProviderConfig => x !== null);

  const seen = new Set<string>();
  return list.filter((p) => {
    const key = `${p.name}:${p.baseUrl}:${p.model}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function loadConfig(overrides: ConfigOverrides = {}): AppConfig {
  const envName = overrides.env ?? (env("NODE_ENV") || "development");
  const dataDir = overrides.dataDir ?? path.resolve(process.cwd(), env("DATA_DIR") || "data");
  const publicDir = overrides.publicDir ?? path.resolve(process.cwd(), env("PUBLIC_DIR") || "public");
  const webDistDir =
    overrides.webDistDir ??
    path.resolve(process.cwd(), env("WEB_DIST_DIR") || path.join("..", "..", "frontend", "dist"));
  const providers = overrides.llm?.providers ?? gatherProviders();
  const shouldMock =
    envName === "test" || env("LLM_MOCK") === "1" || providers.length === 0;

  const sessionSecret =
    overrides.sessionSecret ??
    (env("SESSION_SECRET") || (envName === "production" ? "" : "dev-insecure-session-secret"));
  if (!sessionSecret) throw new Error("SESSION_SECRET is required in production");

  const appBaseUrl = overrides.appBaseUrl ?? (env("APP_BASE_URL") || "http://localhost:5173");
  const configuredOrigins = csv("CORS_ORIGINS");
  const defaultOrigins =
    envName === "production"
      ? [appBaseUrl]
      : [appBaseUrl, "http://localhost:5173", "http://127.0.0.1:5173"];
  const corsOrigins =
    overrides.corsOrigins ??
    Array.from(new Set(configuredOrigins.length ? configuredOrigins : defaultOrigins));
  const rawDriver = env("DB_DRIVER").toLowerCase();
  const databaseUrl = env("DATABASE_URL");
  if (["postgres", "postgresql", "pg"].includes(rawDriver) || /^postgres(ql)?:\/\//i.test(databaseUrl)) {
    throw new Error("PostgreSQL is no longer supported; use DB_DRIVER=mysql or sqlite");
  }
  if (rawDriver && !["sqlite", "mysql", "mariadb"].includes(rawDriver)) {
    throw new Error(`Unsupported DB_DRIVER: ${rawDriver}`);
  }
  const dbDriver =
    overrides.db?.driver ??
    (rawDriver === "sqlite"
      ? "sqlite"
      : rawDriver === "mysql" || rawDriver === "mariadb" || databaseUrl
        ? "mysql"
        : "sqlite");
  const dbUrl = overrides.db?.url ?? databaseUrl;
  if (dbDriver === "mysql" && !dbUrl) {
    throw new Error("DATABASE_URL is required when DB_DRIVER=mysql");
  }

  const rawCookieSecure = env("COOKIE_SECURE");
  const cookieSecure =
    overrides.cookieSecure ??
    (rawCookieSecure ? bool("COOKIE_SECURE", true) : envName === "production");

  return {
    env: envName,
    port: overrides.port ?? num("PORT", 3100),
    host: overrides.host ?? (env("HOST") || "127.0.0.1"),
    logLevel: overrides.logLevel ?? (env("LOG_LEVEL") || "info"),
    appBaseUrl,
    dataDir,
    dbPath: overrides.dbPath ?? (env("DB_PATH") || path.join(dataDir, "app.db")),
    db: {
      driver: dbDriver,
      url: dbUrl,
      poolMax: overrides.db?.poolMax ?? num("DB_POOL_MAX", 10),
      ssl: overrides.db?.ssl ?? bool("DB_SSL", false)
    },
    publicDir,
    webDistDir,
    uploadsDir:
      overrides.uploadsDir ??
      path.resolve(process.cwd(), env("UPLOAD_DIR") || path.join(dataDir, "uploads")),
    demoMode: overrides.demoMode ?? (env("DEMO_MODE") === "1" || envName === "test"),
    demoResetToken: overrides.demoResetToken ?? (env("DEMO_RESET_TOKEN") || "change-me"),
    cookieName: overrides.cookieName ?? "yl_session",
    cookieSecure,
    sessionSecret,
    sessionTtlMs: overrides.sessionTtlMs ?? num("SESSION_TTL_MS", 7 * 24 * 60 * 60 * 1000),
    masterKeyB64: overrides.masterKeyB64 ?? (env("MASTER_KEY") || env("APP_MASTER_KEY_B64")),
    amapWebKey: overrides.amapWebKey ?? (env("AMAP_WEB_KEY") || env("AMAP_API_KEY")),
    // 测试环境默认不访问外部天气接口，保证 CI 稳定；需要验证该链路的用例可显式打开。
    weatherPublicFallback:
      overrides.weatherPublicFallback ??
      (envName === "test" ? false : bool("WEATHER_PUBLIC_FALLBACK", true)),
    sms:
      overrides.sms ??
      {
        provider: env("SMS_PROVIDER").toLowerCase(),
        webhookUrl: env("SMS_WEBHOOK_URL"),
        webhookToken: env("SMS_WEBHOOK_TOKEN"),
        signName: env("SMS_SIGN_NAME"),
        templateCode: env("SMS_TEMPLATE_CODE"),
        timeoutMs: num("SMS_TIMEOUT_MS", 5_000)
      },
    corsOrigins,
    trustProxy: overrides.trustProxy ?? bool("TRUST_PROXY", false),
    rateLimit: {
      enabled: overrides.rateLimit?.enabled ?? bool("RATE_LIMIT_ENABLED", true),
      windowMs: overrides.rateLimit?.windowMs ?? num("RATE_LIMIT_WINDOW_MS", 60_000),
      max: overrides.rateLimit?.max ?? num("RATE_LIMIT_MAX", 300),
      authMax: overrides.rateLimit?.authMax ?? num("RATE_LIMIT_AUTH_MAX", 20),
      aiMax: overrides.rateLimit?.aiMax ?? num("RATE_LIMIT_AI_MAX", 40),
      uploadMax: overrides.rateLimit?.uploadMax ?? num("RATE_LIMIT_UPLOAD_MAX", 20),
      locationMax: overrides.rateLimit?.locationMax ?? num("RATE_LIMIT_LOCATION_MAX", 120)
    },
    retention: {
      locationDays: overrides.retention?.locationDays ?? num("RETENTION_LOCATION_DAYS", 90),
      toolLogDays: overrides.retention?.toolLogDays ?? num("RETENTION_TOOL_LOG_DAYS", 30),
      auditDays: overrides.retention?.auditDays ?? num("RETENTION_AUDIT_DAYS", 180),
      alertDays: overrides.retention?.alertDays ?? num("RETENTION_ALERT_DAYS", 180),
      posterDays: overrides.retention?.posterDays ?? num("RETENTION_POSTER_DAYS", 7),
      uploadDays: overrides.retention?.uploadDays ?? num("RETENTION_UPLOAD_DAYS", 30)
    },
    llm: {
      mode: overrides.llm?.mode ?? (shouldMock ? "mock" : "live"),
      timeoutMs: overrides.llm?.timeoutMs ?? num("LLM_TIMEOUT_MS", 20_000),
      maxRetries: overrides.llm?.maxRetries ?? num("LLM_MAX_RETRIES", 2),
      providers
    }
  };
}
