import type { AppConfig } from "../config.js";

export type WeatherSource = "amap" | "open-meteo" | "demo";

export type WeatherToday = {
  city: string;
  summary: string;
  tempC: number | null;
  hiC: number | null;
  loC: number | null;
  source: WeatherSource;
  updatedAt: number;
};

/** 对外展示的真实数据源名称；真实数据不应被误标为「演示数据」。 */
export function weatherSourceLabel(source: WeatherSource | string | undefined): string {
  if (source === "amap") return "高德";
  if (source === "open-meteo") return "Open-Meteo";
  return "演示数据";
}

function toNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

async function fetchJson(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs = 5_000
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function demoWeather(location: string): WeatherToday {
  return {
    city: location || "南京",
    summary: "多云（演示数据）",
    tempC: 18,
    hiC: 21,
    loC: 14,
    source: "demo",
    updatedAt: Date.now()
  };
}

/** WMO weather code → 长辈听得懂的中文说法 */
const WMO_ZH: Record<number, string> = {
  0: "晴",
  1: "晴间多云",
  2: "多云",
  3: "阴",
  45: "有雾",
  48: "有雾凇",
  51: "小毛毛雨",
  53: "毛毛雨",
  55: "较大毛毛雨",
  56: "冻毛毛雨",
  57: "强冻毛毛雨",
  61: "小雨",
  63: "中雨",
  65: "大雨",
  66: "冻雨",
  67: "强冻雨",
  71: "小雪",
  73: "中雪",
  75: "大雪",
  77: "米雪",
  80: "阵雨",
  81: "中阵雨",
  82: "强阵雨",
  85: "阵雪",
  86: "强阵雪",
  95: "雷雨",
  96: "雷雨伴冰雹",
  99: "强雷雨伴冰雹"
};

/** 从「南京市鼓楼区湖南路街道 3 号」这类地址里取出可用于地理编码的城市名 */
function cityCandidate(location: string): string {
  const head = location.trim().split(/[，,\s]/)[0] ?? "";
  const short = head.replace(/(省|市|区|县|镇|街道|路|号|栋|幢|室).*$/u, "");
  return short || head.slice(0, 2) || "南京";
}

/**
 * 免密钥真实天气：Open-Meteo 地理编码 + 当前天气。
 * 网络不通、限流或地址无法解析时返回 null，由调用方继续降级。
 */
async function fetchOpenMeteo(
  location: string,
  fetchImpl: typeof fetch
): Promise<WeatherToday | null> {
  const city = cityCandidate(location);
  const geo = await fetchJson(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=zh&format=json`,
    fetchImpl
  );
  const place = geo?.results?.[0];
  const lat = toNumber(place?.latitude);
  const lng = toNumber(place?.longitude);
  if (lat === null || lng === null) return null;

  const query = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    current: "temperature_2m,weather_code,wind_speed_10m",
    daily: "temperature_2m_max,temperature_2m_min",
    timezone: "Asia/Shanghai",
    forecast_days: "1"
  });
  const data = await fetchJson(
    `https://api.open-meteo.com/v1/forecast?${query.toString()}`,
    fetchImpl
  );
  const current = data?.current;
  if (!current) return null;

  const code = toNumber(current.weather_code);
  const summary = code !== null ? WMO_ZH[code] ?? "天气变化中" : "天气变化中";
  const wind = toNumber(current.wind_speed_10m);
  const tempC = toNumber(current.temperature_2m);
  const hiC = toNumber(data?.daily?.temperature_2m_max?.[0]);
  const loC = toNumber(data?.daily?.temperature_2m_min?.[0]);

  return {
    city: typeof place?.name === "string" && place.name ? place.name : city,
    summary: wind !== null && wind >= 20 ? `${summary}，风有点大` : summary,
    tempC,
    hiC,
    loC,
    source: "open-meteo",
    updatedAt: Date.now()
  };
}

export function createWeatherService(
  config: AppConfig,
  fetchImpl: typeof fetch = globalThis.fetch
) {
  const cache = new Map<string, { ts: number; value: WeatherToday }>();

  async function fromAmap(location: string): Promise<WeatherToday | null> {
    const key = config.amapWebKey;
    if (!key) return null;

    const geo = await fetchJson(
      `https://restapi.amap.com/v3/geocode/geo?address=${encodeURIComponent(location)}&key=${encodeURIComponent(key)}`,
      fetchImpl
    );
    const item = geo?.geocodes?.[0];
    const adcode = typeof item?.adcode === "string" ? item.adcode : "";
    if (!adcode) return null;

    const weather = await fetchJson(
      `https://restapi.amap.com/v3/weather/weatherInfo?city=${encodeURIComponent(adcode)}&key=${encodeURIComponent(key)}&extensions=base`,
      fetchImpl
    );
    const live = weather?.lives?.[0];
    if (!live) return null;

    return {
      city: typeof live.city === "string" && live.city ? live.city : location,
      summary:
        `${typeof live.weather === "string" ? live.weather : "天气未知"} ` +
        `${typeof live.winddirection === "string" ? live.winddirection : ""}风` +
        `${typeof live.windpower === "string" ? live.windpower : ""}级`.trim(),
      tempC: toNumber(live.temperature),
      hiC: null,
      loC: null,
      source: "amap",
      updatedAt: Date.now()
    };
  }

  async function getToday(location: string): Promise<WeatherToday> {
    const cached = cache.get(location);
    if (cached && Date.now() - cached.ts < 10 * 60 * 1000) return cached.value;

    // 串行尝试：高德成功就不再打公共接口，避免无谓外部请求。
    const fromAmapResult = await fromAmap(location);
    if (fromAmapResult) {
      cache.set(location, { ts: Date.now(), value: fromAmapResult });
      return fromAmapResult;
    }

    if (config.weatherPublicFallback) {
      const publicResult = await fetchOpenMeteo(location, fetchImpl);
      if (publicResult) {
        cache.set(location, { ts: Date.now(), value: publicResult });
        return publicResult;
      }
    }

    // 演示数据不进缓存：配置好 Key 或网络恢复后应立刻生效。
    return demoWeather(location);
  }

  return { getToday };
}

export type WeatherService = ReturnType<typeof createWeatherService>;
