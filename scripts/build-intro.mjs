/**
 * 把《作品介绍文档.md》渲染成一个可以放在演示站 /intro/ 的在线页面。
 *
 * 用法：
 *   node scripts/build-intro.mjs [输出目录，默认 .build-intro]
 * 产物：
 *   <out>/index.html + <out>/assets/*（作品介绍素材副本）
 * 发布：把整个目录上传到服务器 /var/www/yinling-intro/（见 scripts/README 或记忆）
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mdPath = path.join(root, "docs/评审材料/作品介绍文档.md");
const srcAssets = path.join(root, "docs/评审材料/作品介绍素材");
const outDir = path.resolve(root, process.argv[2] ?? ".build-intro");

let md = await fs.readFile(mdPath, "utf8");

// 文档开头的三个标题放进页面头部，正文从引言开始
const sliceAt = md.indexOf("> 我们最初想得很简单");
if (sliceAt > 0) md = md.slice(sliceAt);

const html = marked.parse(md, { gfm: true, breaks: false });

// 图片改为相对 assets/，并补上懒加载
let body = html
  .replaceAll('src="作品介绍素材/', 'src="assets/')
  .replace(/<img /g, '<img loading="lazy" ');
// 只出现 HTML 标签的段落（图注 *...*）已有 p>em 样式

// 给章节标题加锚点并收集目录：目录只收「一、二、…」编号章节
const toc = [];
let otherIndex = 0;
body = body.replace(/<h2>([\s\S]*?)<\/h2>/g, (_m, text) => {
  const plain = text.replace(/<[^>]+>/g, "").trim();
  if (/^[一二三四五六七八九十]+、/.test(plain)) {
    const id = `sec-${toc.length + 1}`;
    toc.push({ id, text: plain });
    return `<h2 id="${id}">${text}</h2>`;
  }
  return `<h2 id="sub-${++otherIndex}">${text}</h2>`;
});

const tocHtml = toc
  .map((item) => `<a href="#${item.id}">${item.text}</a>`)
  .join("\n        ");

const page = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>银龄守护 · 水韵江苏 — 作品介绍文档</title>
<meta name="description" content="会倾听、也会守护的长辈 AI 陪伴系统。传智杯 AI WEB 网页开发挑战赛国赛作品介绍。">
<style>
:root {
  --paper: #f5f3ed;
  --paper-2: #fbfaf6;
  --card: #ffffff;
  --ink: #1b2a27;
  --ink-soft: #3d4c47;
  --muted: #5f706a;
  --green: #12352c;
  --celadon: #2f6159;
  --celadon-soft: #e7efeb;
  --line: #dde5df;
  --line-strong: #c8d4cd;
  --red: #9c3b2e;
  --serif: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif;
  --sans: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif;
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 80px; }
body {
  margin: 0;
  font-family: var(--sans);
  color: var(--ink-soft);
  background:
    radial-gradient(1200px 500px at 85% -10%, rgba(47,97,89,.10), transparent 60%),
    radial-gradient(900px 420px at 0% 0%, rgba(156,59,46,.05), transparent 55%),
    var(--paper);
  line-height: 1.9;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--celadon); text-decoration: none; }
a:hover { text-decoration: underline; }

/* 顶部导航 */
.topbar {
  position: sticky; top: 0; z-index: 20;
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding: 12px clamp(16px, 4vw, 48px);
  background: rgba(245,243,237,.88);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--line);
}
.brand { display: flex; align-items: center; gap: 10px; font-family: var(--serif); font-weight: 700; letter-spacing: .06em; color: var(--green); font-size: 18px; }
.brand i { width: 30px; height: 30px; border-radius: 50%; background: var(--green); color: #fff; display: grid; place-items: center; font-style: normal; font-size: 15px; }
.topbar nav { display: flex; gap: 18px; font-size: 14px; flex-wrap: wrap; }
.topbar nav a { color: var(--ink-soft); }

/* 页首 */
.hero {
  max-width: 1120px; margin: 0 auto; padding: clamp(36px, 6vw, 76px) 24px 28px;
}
.kicker { font-size: 13px; letter-spacing: .22em; color: var(--celadon); font-weight: 600; }
.hero h1 {
  font-family: var(--serif); color: var(--green);
  font-size: clamp(34px, 5.4vw, 60px); line-height: 1.18; margin: 14px 0 10px; letter-spacing: .03em;
}
.hero .sub { font-family: var(--serif); font-size: clamp(18px, 2.3vw, 25px); color: var(--ink); margin: 0 0 22px; }
.chips { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 22px; }
.chip {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 7px 14px; border: 1px solid var(--line-strong); border-radius: 999px;
  background: var(--paper-2); color: var(--ink-soft); font-size: 13.5px; white-space: nowrap;
}
.chip b { color: var(--green); font-weight: 600; }
.chip.link { background: var(--green); border-color: var(--green); color: #f4f1e8; }
.chip.link:hover { text-decoration: none; background: #0d2a22; }

/* 目录 */
.toc {
  max-width: 1120px; margin: 26px auto 0; padding: 0 24px;
}
.toc-inner {
  background: var(--paper-2); border: 1px solid var(--line); border-radius: 16px;
  padding: 18px 22px; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 4px 24px;
  font-size: 14px;
}
.toc-inner a { padding: 4px 0; color: var(--ink-soft); }
.toc-inner a:hover { color: var(--celadon); }

/* 正文 */
main {
  max-width: 900px; margin: 26px auto 80px; padding: 0 24px;
}
main > blockquote:first-child {
  margin: 8px 0 34px; padding: 20px 24px; border-left: 4px solid var(--celadon);
  background: var(--paper-2); border-radius: 0 14px 14px 0; color: var(--ink); font-size: 16.5px;
}
main h2 {
  font-family: var(--serif); color: var(--green);
  font-size: clamp(24px, 3vw, 30px); line-height: 1.35; letter-spacing: .02em;
  margin: 54px 0 18px; padding-left: 16px; position: relative;
  border-bottom: 1px solid var(--line); padding-bottom: 12px;
}
main h2::before {
  content: ""; position: absolute; left: 0; top: 6px; bottom: 18px; width: 4px; border-radius: 2px;
  background: var(--red);
}
main h3 {
  font-family: var(--serif); color: var(--ink); font-size: 20px; line-height: 1.5; margin: 30px 0 10px;
}
main p { margin: 12px 0; font-size: 16px; }
main strong { color: var(--green); font-weight: 600; }
main ul, main ol { padding-left: 22px; margin: 10px 0; }
main li { margin: 6px 0; font-size: 16px; }
main hr { border: none; border-top: 1px solid var(--line); margin: 40px 0; }
main blockquote {
  margin: 18px 0; padding: 12px 18px; border-left: 3px solid var(--line-strong);
  background: var(--paper-2); border-radius: 0 10px 10px 0;
}
main code {
  font-family: Consolas, "SFMono-Regular", Menlo, monospace; font-size: 13.5px;
  background: #edf1ed; color: #23463c; padding: 2px 5px; border-radius: 5px;
  word-break: break-word;
}
main pre { background: #16302b; color: #e8ece6; padding: 14px 16px; border-radius: 12px; overflow-x: auto; }
main pre code { background: transparent; color: inherit; padding: 0; }

/* 表格 */
main table {
  display: block; width: 100%; overflow-x: auto;
  border-collapse: collapse; margin: 18px 0; font-size: 14.5px; line-height: 1.7;
  background: var(--card); border: 1px solid var(--line); border-radius: 12px;
}
main th, main td { border-bottom: 1px solid var(--line); padding: 10px 13px; text-align: left; vertical-align: top; }
main th { background: var(--celadon-soft); color: var(--green); font-weight: 600; white-space: nowrap; }
main tr:last-child td { border-bottom: none; }
main td:first-child { color: var(--ink); font-weight: 500; }

/* 图片与图注 */
main img {
  display: block; width: 100%; height: auto; margin: 26px 0 8px;
  border-radius: 14px; border: 1px solid var(--line);
  box-shadow: 0 10px 30px -18px rgba(18,53,44,.35);
  background: #fff;
}
main p:has(> em:only-child) { text-align: center; margin: 6px 0 26px; }
main p > em:only-child { font-style: normal; color: var(--muted); font-size: 13.5px; }

footer {
  border-top: 1px solid var(--line); background: var(--paper-2);
  padding: 26px 24px 34px; text-align: center; color: var(--muted); font-size: 13.5px;
}
footer a { color: var(--celadon); }

@media (max-width: 640px) {
  .topbar nav { display: none; }
  main p, main li { font-size: 15.5px; }
  main table { display: block; }
}
@media print {
  .topbar, .toc { display: none; }
  body { background: #fff; }
  main { max-width: none; padding: 0; }
  main img { box-shadow: none; }
}
</style>
</head>
<body>

<header class="topbar">
  <a class="brand" href="/"><i>银</i>银龄守护</a>
  <nav>
    <a href="/">在线体验</a>
    <a href="#sec-1">作品详情</a>
    <a href="#sec-2">项目亮点</a>
    <a href="#sec-3">AI 测试</a>
    <a href="#sec-4">关键技术</a>
    <a href="#sec-5">图片</a>
  </nav>
</header>

<section class="hero">
  <div class="kicker">传智杯 · AI WEB 网页开发挑战赛 · 国赛作品</div>
  <h1>银龄守护 · 水韵江苏</h1>
  <p class="sub">会倾听、也会守护的长辈 AI 陪伴系统</p>
  <div class="chips">
    <a class="chip link" href="https://yinling.yuanxusoftware.top" target="_blank" rel="noopener">在线体验 https://yinling.yuanxusoftware.top</a>
    <span class="chip"><b>团队</b> 碎碎冰</span>
    <span class="chip"><b>学校</b> 南京传媒学院</span>
    <span class="chip"><b>形态</b> 长辈陪伴屏 + 家人照护台</span>
    <span class="chip"><b>代码</b> github.com/styhxn/yinling-shouhu</span>
  </div>
</section>

<nav class="toc" aria-label="目录">
  <div class="toc-inner">
    ${tocHtml}
  </div>
</nav>

<main>
${body}
</main>

<footer>
  银龄守护 · 水韵江苏 — 传智杯 AI WEB 网页开发挑战赛国赛作品介绍文档<br>
  在线体验 <a href="https://yinling.yuanxusoftware.top">yinling.yuanxusoftware.top</a> · 代码仓库 <a href="https://github.com/styhxn/yinling-shouhu">github.com/styhxn/yinling-shouhu</a>
</footer>
</body>
</html>
`;

await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(path.join(outDir, "assets"), { recursive: true });
await fs.writeFile(path.join(outDir, "index.html"), page, "utf8");
await fs.cp(srcAssets, path.join(outDir, "assets"), { recursive: true });

console.log(`已生成 ${path.join(outDir, "index.html")}（目录 ${toc.length} 项）`);
