/**
 * 手机端适配核验：覆盖全部路由，在窄屏下截图 + 检测横向溢出。
 *
 * 用法：
 *   node scripts/mobile-audit.mjs [输出目录]
 *   SHOT_BASE=https://域名 node scripts/visual-shot.mjs  （本脚本走同一 BASE 环境变量）
 *
 * 与 visual-shot.mjs 的区别：本脚本每个页面都跑手机宽度，并用脚本量出
 * 横向溢出的元素（选择器 + 溢出像素），让适配问题可定位、可复测，而非凭肉眼看图猜。
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import WebSocket from "ws";

const EDGE_CANDIDATES = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe"
];
const BASE = process.env.SHOT_BASE ?? "https://yinling.yuanxusoftware.top";
const PORT = 9347;
const OUT_DIR = path.resolve(process.argv[2] ?? ".mobile-audit");
const W = 390;
const H = 844;

/** 全部可访问路由。带 :id 的动态页用演示数据中的固定编号。 */
const PAGES = [
  { name: "00-role-select", url: "/", role: null },
  { name: "01-login-family", url: "/login/family", role: null },
  { name: "02-login-elder", url: "/login/elder", role: null },
  { name: "03-companion", url: "/smart-companion", role: null },
  { name: "10-kiosk", url: "/elder", role: "elder" },
  { name: "11-elder-today", url: "/elder/today", role: "elder" },
  { name: "12-chat", url: "/elder/chat", role: "elder" },
  { name: "13-diet", url: "/elder/diet", role: "elder" },
  { name: "14-story-list", url: "/elder/story", role: "elder" },
  { name: "15-story-new", url: "/elder/story/new", role: "elder" },
  { name: "16-meds", url: "/elder/meds", role: "elder" },
  { name: "17-safety", url: "/elder/safety", role: "elder" },
  { name: "18-scam", url: "/elder/safety/scam", role: "elder" },
  { name: "19-help", url: "/elder/safety/help", role: "elder" },
  { name: "20-roleplay", url: "/elder/safety/roleplay", role: "elder" },
  { name: "21-elder-settings", url: "/elder/settings", role: "elder" },
  { name: "30-family", url: "/family", role: "family" },
  { name: "31-family-care", url: "/family/care", role: "family" },
  { name: "32-family-profile", url: "/family/profile", role: "family" },
  { name: "33-family-invite", url: "/family/invite", role: "family" },
  { name: "34-add-elder", url: "/family/elders/new", role: "family" },
  { name: "35-family-settings", url: "/family/settings", role: "family" }
];

/** 找出横向溢出：文档 scrollWidth 超出视口，并列出具体越界元素。 */
const AUDIT_EXPR = `(() => {
  const vw = document.documentElement.clientWidth;
  const docScroll = document.documentElement.scrollWidth;
  const bodyScroll = document.body ? document.body.scrollWidth : 0;
  const overflow = Math.max(docScroll, bodyScroll) - vw;
  const offenders = [];
  if (overflow > 1) {
    const all = Array.from(document.querySelectorAll('body *'));
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const right = r.right + window.scrollX;
      const left = r.left + window.scrollX;
      if (right > vw + 1 || left < -1) {
        const cls = (el.className && typeof el.className === 'string') ? '.' + el.className.trim().split(/\\s+/).slice(0,3).join('.') : '';
        offenders.push({
          tag: el.tagName.toLowerCase(),
          cls: cls.slice(0, 80),
          left: Math.round(left),
          right: Math.round(right),
          w: Math.round(r.width)
        });
        if (offenders.length >= 12) break;
      }
    }
  }
  return { vw, docScroll, bodyScroll, overflow, offenders };
})()`;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function findEdge() {
  for (const file of EDGE_CANDIDATES) {
    try {
      await fs.access(file);
      return file;
    } catch {
      /* 继续 */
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
        this.events.set(method, list.filter((fn) => fn !== handler));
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
  const userData = path.resolve(".tmp-edge-audit");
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

  const report = [];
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
        width: W,
        height: H,
        deviceScaleFactor: 1,
        mobile: true
      });

      const loaded = cdp.once("Page.loadEventFired");
      await cdp.send("Page.navigate", { url: `${BASE}${page.url}` });
      await loaded.catch(() => {});
      await sleep(1500);

      const evalRes = await cdp.send("Runtime.evaluate", {
        expression: AUDIT_EXPR,
        returnByValue: true
      });
      const audit = evalRes.result?.value ?? { overflow: -1, offenders: [] };

      const shot = await cdp.send("Page.captureScreenshot", {
        format: "jpeg",
        quality: 78,
        captureBeyondViewport: false
      });
      const file = path.join(OUT_DIR, `${page.name}.jpg`);
      await fs.writeFile(file, Buffer.from(shot.data, "base64"));

      // 长页面额外滚到底再截一张：底部往往藏着新加的卡片，首屏看不到。
      const heightInfo = await cdp.send("Runtime.evaluate", {
        expression: "({h: document.documentElement.scrollHeight, vh: window.innerHeight})",
        returnByValue: true
      });
      const pageHeight = heightInfo.result?.value?.h ?? 0;
      const viewportHeight = heightInfo.result?.value?.vh ?? H;
      if (pageHeight > viewportHeight + 200) {
        await cdp.send("Runtime.evaluate", {
          expression: "window.scrollTo(0, document.documentElement.scrollHeight)"
        });
        await sleep(500);
        const bottomShot = await cdp.send("Page.captureScreenshot", {
          format: "jpeg",
          quality: 78,
          captureBeyondViewport: false
        });
        await fs.writeFile(
          path.join(OUT_DIR, `${page.name}-bottom.jpg`),
          Buffer.from(bottomShot.data, "base64")
        );
      }

      const row = {
        page: page.name,
        url: page.url,
        overflow: audit.overflow,
        offenders: audit.offenders
      };
      report.push(row);
      const flag = audit.overflow > 1 ? `溢出 ${audit.overflow}px` : "OK";
      console.log(`${page.name.padEnd(20)} ${flag}`);
      if (audit.overflow > 1) {
        for (const o of audit.offenders.slice(0, 5)) {
          console.log(`    └ ${o.tag}${o.cls} [${o.left}..${o.right}] w=${o.w}`);
        }
      }
    }

    await fs.writeFile(
      path.join(OUT_DIR, "report.json"),
      JSON.stringify({ base: BASE, width: W, report }, null, 2)
    );
    const bad = report.filter((row) => row.overflow > 1);
    console.log(`\n核验完成：${report.length} 页，${bad.length} 页存在横向溢出。`);
    ws.close();
  } finally {
    child.kill();
    await sleep(300);
    await fs.rm(userData, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error("核验失败：", err.message);
  process.exit(1);
});
