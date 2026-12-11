/**
 * 视觉核验截图：用无头 Edge + CDP 直接出图，绕开预览面板截图不稳定的问题。
 *
 * 用法：
 *   node scripts/visual-shot.mjs [输出目录]
 * 依赖：本机 Edge、node_modules/ws
 *
 * 说明：脚本只做「登录态注入 + 逐页截图」，不修改任何业务代码。
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import WebSocket from "ws";

const EDGE_CANDIDATES = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe"
];
const BASE = process.env.SHOT_BASE ?? "http://118.31.106.211:3200";
const PORT = 9333;
const OUT_DIR = path.resolve(process.argv[2] ?? "docs/视觉核验");

/** 要拍的页面：file 名 + 路径 + 登录身份（null 表示游客） + 视口 */
const QA_PAGES = [
  { name: "01-landing", url: "/", role: null, w: 1440, h: 900 },
  { name: "02-kiosk", url: "/elder", role: "elder", w: 1440, h: 900 },
  { name: "03-elder-today", url: "/elder/today", role: "elder", w: 1440, h: 900 },
  { name: "04-chat", url: "/elder/chat", role: "elder", w: 1440, h: 900 },
  { name: "05-family", url: "/family", role: "family", w: 1440, h: 1200 },
  { name: "06-roleplay", url: "/elder/safety/roleplay", role: "elder", w: 1440, h: 900 },
  { name: "07-meds", url: "/elder/meds", role: "elder", w: 1440, h: 900 },
  { name: "08-kiosk-mobile", url: "/elder", role: "elder", w: 390, h: 844 },
  { name: "09-memory", url: "/elder/story", role: "elder", w: 1440, h: 900 },
  { name: "10-family-care", url: "/family/care", role: "family", w: 1440, h: 900 },
  { name: "11-safety", url: "/elder/safety", role: "elder", w: 1440, h: 900 },
  { name: "12-diet", url: "/elder/diet", role: "elder", w: 1440, h: 900 },
  { name: "13-diet-mobile", url: "/elder/diet", role: "elder", w: 390, h: 844 },
  { name: "14-companion", url: "/smart-companion", role: null, w: 1440, h: 900 },
  { name: "14-companion", url: "/smart-companion", role: null, w: 1440, h: 900 },
  { name: "13-diet-mobile", url: "/elder/diet", role: "elder", w: 390, h: 844 },
  { name: "14-companion", url: "/smart-companion", role: null, w: 1440, h: 900 },
  { name: "14-companion", url: "/smart-companion", role: null, w: 1440, h: 900 }
];

/** 文档里引用的截图，文件名与 docs/评审材料/作品介绍文档.md 一致，直接覆盖旧图 */
const DOC_PAGES = [
  { name: "01-home", url: "/", role: null, w: 1440, h: 900 },
  { name: "02-kiosk", url: "/elder", role: "elder", w: 1440, h: 900 },
  { name: "03-diet", url: "/elder/diet", role: "elder", w: 1440, h: 900 },
  { name: "04-meds", url: "/elder/meds", role: "elder", w: 1440, h: 900 },
  { name: "05-chat", url: "/elder/chat", role: "elder", w: 1440, h: 900 },
  { name: "06-help", url: "/elder/safety/help", role: "elder", w: 1440, h: 900 },
  { name: "07-story", url: "/elder/story", role: "elder", w: 1440, h: 900 },
  { name: "09-safety", url: "/elder/safety", role: "elder", w: 1440, h: 900 },
  { name: "10-family-dashboard", url: "/family", role: "family", w: 1440, h: 1100 },
  { name: "11-family-care", url: "/family/care", role: "family", w: 1440, h: 900 },
  { name: "12-mobile-kiosk", url: "/elder", role: "elder", w: 414, h: 896 }
];

const IS_DOC_SET = (process.env.SHOT_SET ?? "qa") === "docs";
const PAGES = IS_DOC_SET ? DOC_PAGES : QA_PAGES;
const FORMAT = IS_DOC_SET ? "png" : "jpeg";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function findEdge() {
  for (const file of EDGE_CANDIDATES) {
    try {
      await fs.access(file);
      return file;
    } catch {
      /* 继续找下一个 */
    }
  }
  throw new Error("找不到 Edge 可执行文件");
}

async function waitForDevtools() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return;
    } catch {
      /* 还没起来 */
    }
    await sleep(250);
  }
  throw new Error("Edge 调试端口没有就绪");
}

/** 用演示接口拿 Cookie，注入到无头浏览器，免去手工登录 */
async function demoCookie(role) {
  const res = await fetch(`${BASE}/api/auth/demo-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role })
  });
  if (!res.ok) throw new Error(`demo-login(${role}) 失败：${res.status}`);
  const raw = res.headers.getSetCookie?.() ?? [];
  return raw.map((line) => {
    const [pair] = line.split(";");
    const index = pair.indexOf("=");
    return { name: pair.slice(0, index), value: pair.slice(index + 1) };
  });
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
        return;
      }
      const handlers = this.events.get(msg.method);
      if (handlers) handlers.forEach((fn) => fn(msg.params));
    });
  }

  send(method, params = {}) {
    const id = (this.id += 1);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`${method} 超时`));
        }
      }, 30_000);
    });
  }

  once(method) {
    return new Promise((resolve) => {
      const handler = (params) => {
        const list = this.events.get(method) ?? [];
        this.events.set(
          method,
          list.filter((fn) => fn !== handler)
        );
        resolve(params);
      };
      const list = this.events.get(method) ?? [];
      this.events.set(method, [...list, handler]);
    });
  }
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const edge = await findEdge();
  const userData = path.resolve(".tmp-edge-profile");
  const child = spawn(
    edge,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${userData}`,
      "--no-first-run",
      "--disable-extensions",
      "about:blank"
    ],
    { stdio: "ignore" }
  );

  try {
    await waitForDevtools();
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const target = list.find((item) => item.type === "page");
    if (!target) throw new Error("没有可用的页面 target");

    const ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });
    const cdp = new Cdp(ws);

    await cdp.send("Page.enable");
    await cdp.send("Network.enable");
    await cdp.send("Runtime.enable");

    const cookieCache = new Map();
    for (const page of PAGES) {
      if (page.role && !cookieCache.has(page.role)) {
        cookieCache.set(page.role, await demoCookie(page.role));
      }
      await cdp.send("Network.clearBrowserCookies");
      const cookies = page.role ? cookieCache.get(page.role) : [];
      for (const cookie of cookies) {
        await cdp.send("Network.setCookie", {
          name: cookie.name,
          value: cookie.value,
          domain: new URL(BASE).hostname,
          path: "/"
        });
      }

      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: page.w,
        height: page.h,
        deviceScaleFactor: 1,
        mobile: page.w < 600
      });

      const loaded = cdp.once("Page.loadEventFired");
      await cdp.send("Page.navigate", { url: `${BASE}${page.url}` });
      await loaded.catch(() => {});
      // 等入场动画与懒加载数据落定
      await sleep(page.w < 600 ? 1400 : 1800);

      const shot = await cdp.send("Page.captureScreenshot", {
        format: FORMAT,
        ...(FORMAT === "jpeg" ? { quality: 82 } : {}),
        captureBeyondViewport: false
      });
      const ext = FORMAT === "png" ? "png" : "jpg";
      const file = path.join(OUT_DIR, `${page.name}.${ext}`);
      await fs.writeFile(file, Buffer.from(shot.data, "base64"));
      console.log(`已截图 ${page.name} → ${file}`);
    }

    ws.close();
  } finally {
    child.kill();
    await sleep(300);
    await fs.rm(userData, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error("截图失败：", err.message);
  process.exit(1);
});
