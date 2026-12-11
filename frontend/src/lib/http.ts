export const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api";

let lastUnauthorizedAt = 0;

/** 访客态标记：登录成功时写入，登出时清除。用它区分「从没登录」与「登录过期」。 */
export const SESSION_FLAG = "yl:had-session";

function notifyUnauthorized(path: string) {
  if (path.startsWith("/auth/")) return;
  // 公开页（首页、登录入口、数字人陪伴页）在未登录时会探测接口拿 401，
  // 这是正常情况，不该弹「登录已过期」——第一次来的人会以为系统坏了。
  const route = window.location.pathname;
  const isPublicRoute =
    route === "/" ||
    route.startsWith("/login") ||
    route.startsWith("/join") ||
    route.startsWith("/invite") ||
    route.startsWith("/smart-companion");
  if (isPublicRoute) return;
  // 从没登录过的人，任何页面都不提示过期
  try {
    if (window.localStorage.getItem(SESSION_FLAG) !== "1") return;
  } catch {
    return;
  }
  const now = Date.now();
  if (now - lastUnauthorizedAt < 3000) return;
  lastUnauthorizedAt = now;
  window.dispatchEvent(new CustomEvent("yl:unauthorized"));
}

/** 后端错误码转中文提示；code 字段仍保留原值供逻辑判断，只把展示文案中文化。 */
const ERROR_MESSAGE_ZH: Record<string, string> = {
  invalid_body: "提交的内容格式不对，请检查一下",
  empty_prompt: "请先说点什么",
  forbidden: "您暂时没有权限做这件事",
  not_found: "没有找到对应的内容",
  missing_config: "服务还没配置好，请联系管理员",
  no_model_provider: "智能服务暂时不可用，请稍后再试",
  phone_in_use: "这个手机号已经绑定过了",
  invalid_code: "验证码或绑定码不对，请再核对一下",
  code_expired: "验证码已过期，请重新获取",
  rate_limited: "操作太频繁了，请稍等一下再试",
  confirmation_not_found: "这条确认已经找不到了",
  confirmation_used: "这条确认已经处理过了",
  confirmation_expired: "这条确认已过期，请重新发起",
  http_400: "提交的内容有问题，请检查一下",
  http_401: "登录已过期，请重新登录",
  http_403: "您暂时没有权限做这件事",
  http_404: "没有找到对应的内容",
  http_429: "操作太频繁了，请稍等一下再试",
  http_500: "服务暂时出了点问题，请稍后再试",
  http_502: "服务正在恢复，请稍后再试",
  http_503: "服务暂时不可用，请稍后再试"
};

function friendlyMessage(code: string): string {
  if (ERROR_MESSAGE_ZH[code]) return ERROR_MESSAGE_ZH[code];
  if (/^http_5\d\d$/.test(code)) return "服务暂时出了点问题，请稍后再试";
  if (/^http_4\d\d$/.test(code)) return "请求没能完成，请检查一下再试";
  return "操作没能完成，请稍后再试";
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;

  constructor(code: string, message: string, status: number, requestId?: string) {
    super(message || friendlyMessage(code));
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    if (requestId) this.requestId = requestId;
  }
}

export async function httpJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    if (res.status === 401) notifyUnauthorized(path);
    throw new ApiError(
      typeof json?.error === "string" ? json.error : `http_${res.status}`,
      typeof json?.message === "string" ? json.message : "",
      res.status,
      typeof json?.requestId === "string" ? json.requestId : undefined
    );
  }

  return json as T;
}

function filenameFromDisposition(value: string | null): string | null {
  if (!value) return null;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(value);
  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      return utf8[1];
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(value);
  return plain?.[1] ?? null;
}

export async function httpBlob(
  path: string,
  init: RequestInit = {}
): Promise<{ blob: Blob; filename: string | null }> {
  const res = await fetch(`${API_BASE}${path}`, { ...init, credentials: "include" });
  if (!res.ok) {
    if (res.status === 401) notifyUnauthorized(path);
    let json: any = null;
    try {
      json = JSON.parse(await res.text());
    } catch {
      json = null;
    }
    throw new ApiError(
      typeof json?.error === "string" ? json.error : `http_${res.status}`,
      typeof json?.message === "string" ? json.message : "",
      res.status,
      typeof json?.requestId === "string" ? json.requestId : undefined
    );
  }
  return {
    blob: await res.blob(),
    filename: filenameFromDisposition(res.headers.get("content-disposition"))
  };
}
