import { describe, expect, it } from "vitest";
import { loadConfig } from "../config.js";
import { testConfig } from "../testUtils.js";
import { createWeatherService, weatherSourceLabel } from "./weather.js";

describe("weatherSourceLabel", () => {
  it("names every real source correctly instead of calling it demo data", () => {
    expect(weatherSourceLabel("amap")).toBe("高德");
    expect(weatherSourceLabel("open-meteo")).toBe("Open-Meteo");
    expect(weatherSourceLabel("demo")).toBe("演示数据");
    expect(weatherSourceLabel(undefined)).toBe("演示数据");
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

function makeConfig(overrides: Record<string, unknown> = {}) {
  return loadConfig(testConfig({ amapWebKey: "", ...overrides }));
}

function openMeteoStub(options: { geoOk?: boolean; forecastOk?: boolean; code?: number; wind?: number } = {}) {
  const urls: string[] = [];
  const { geoOk = true, forecastOk = true, code = 2, wind = 8 } = options;
  const fetchStub = (async (url: string | URL | Request) => {
    const value = String(url);
    urls.push(value);
    if (value.includes("geocoding-api.open-meteo.com")) {
      return geoOk
        ? jsonResponse({ results: [{ name: "南京", latitude: 32.06, longitude: 118.79 }] })
        : jsonResponse({ results: [] });
    }
    if (value.includes("api.open-meteo.com")) {
      return forecastOk
        ? jsonResponse({
            current: { temperature_2m: 18.4, weather_code: code, wind_speed_10m: wind },
            daily: { temperature_2m_max: [21.1], temperature_2m_min: [14.2] }
          })
        : jsonResponse({});
    }
    return jsonResponse({}, 404);
  }) as unknown as typeof fetch;
  return { fetchStub, urls };
}

describe("createWeatherService 三级降级", () => {
  it("无高德 Key 时返回免密钥真实天气，并带上最高/最低温", async () => {
    const { fetchStub, urls } = openMeteoStub();
    const service = createWeatherService(makeConfig({ weatherPublicFallback: true }), fetchStub);
    const today = await service.getToday("南京市鼓楼区湖南路");

    expect(today.source).toBe("open-meteo");
    expect(today.city).toBe("南京");
    expect(today.summary).toBe("多云");
    expect(today.tempC).toBe(18.4);
    expect(today.hiC).toBe(21.1);
    expect(today.loC).toBe(14.2);
    expect(urls.some((u) => u.includes("geocoding-api.open-meteo.com"))).toBe(true);
  });

  it("关闭公共数据源时直接给演示数据，且不发起外部请求", async () => {
    const { fetchStub, urls } = openMeteoStub();
    const service = createWeatherService(makeConfig({ weatherPublicFallback: false }), fetchStub);
    const today = await service.getToday("南京");

    expect(today.source).toBe("demo");
    expect(today.summary).toContain("演示数据");
    expect(urls).toHaveLength(0);
  });

  it("公共接口解析失败时回退演示数据，不抛错", async () => {
    const { fetchStub } = openMeteoStub({ geoOk: false });
    const service = createWeatherService(makeConfig({ weatherPublicFallback: true }), fetchStub);
    expect((await service.getToday("南京")).source).toBe("demo");
  });

  it("WMO 天气码与大风会转成中文提示", async () => {
    const { fetchStub } = openMeteoStub({ code: 95, wind: 25 });
    const service = createWeatherService(makeConfig({ weatherPublicFallback: true }), fetchStub);
    const today = await service.getToday("南京");
    expect(today.summary).toContain("雷雨");
    expect(today.summary).toContain("风有点大");
  });

  it("配置了高德且成功时不再访问公共接口", async () => {
    const urls: string[] = [];
    const fetchStub = (async (url: string | URL | Request) => {
      const value = String(url);
      urls.push(value);
      if (value.includes("geocode/geo")) {
        return jsonResponse({ geocodes: [{ adcode: "320100" }] });
      }
      if (value.includes("weather/weatherInfo")) {
        return jsonResponse({
          lives: [{ city: "南京市", weather: "晴", winddirection: "东", windpower: "3", temperature: "20" }]
        });
      }
      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const service = createWeatherService(
      makeConfig({ amapWebKey: "fake-key", weatherPublicFallback: true }),
      fetchStub
    );
    const today = await service.getToday("南京");
    expect(today.source).toBe("amap");
    expect(today.tempC).toBe(20);
    expect(urls.some((u) => u.includes("open-meteo"))).toBe(false);
  });

  it("成功结果按地点缓存 10 分钟", async () => {
    const { fetchStub, urls } = openMeteoStub();
    const service = createWeatherService(makeConfig({ weatherPublicFallback: true }), fetchStub);
    await service.getToday("南京");
    const firstCount = urls.length;
    await service.getToday("南京");
    expect(urls.length).toBe(firstCount);
  });

  it("演示数据不进缓存，恢复网络后立即生效", async () => {
    let available = false;
    const fetchStub = (async (url: string | URL | Request) => {
      const value = String(url);
      if (!available) return jsonResponse({}, 503);
      if (value.includes("geocoding-api.open-meteo.com")) {
        return jsonResponse({ results: [{ name: "南京", latitude: 32.06, longitude: 118.79 }] });
      }
      return jsonResponse({
        current: { temperature_2m: 19, weather_code: 0, wind_speed_10m: 4 },
        daily: { temperature_2m_max: [22], temperature_2m_min: [15] }
      });
    }) as unknown as typeof fetch;

    const service = createWeatherService(makeConfig({ weatherPublicFallback: true }), fetchStub);
    expect((await service.getToday("南京")).source).toBe("demo");
    available = true;
    expect((await service.getToday("南京")).source).toBe("open-meteo");
  });
});
