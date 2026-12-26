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
:root { --ink: #111; --muted: #555; --line: #d9d9d9; }
* { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 80px; }
body { margin: 0; font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif; color: #111; background: #fff; line-height: 1.85; }
a { color: #111; text-decoration: underline; }
.topbar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 24px; background: #fff; border-bottom: 1px solid var(--line); }
.brand { display: flex; align-items: center; gap: 8px; font-weight: 700; color: #111; font-size: 17px; text-decoration: none; }
.brand i { width: 26px; height: 26px; border-radius: 50%; background: #111; color: #fff; display: grid; place-items: center; font-style: normal; font-size: 14px; }
.topbar nav { display: flex; gap: 16px; font-size: 14px; flex-wrap: wrap; }
.topbar nav a { color: #333; }
.hero { max-width: 1000px; margin: 0 auto; padding: 36px 24px 8px; }
.kicker { font-size: 13px; color: #555; letter-spacing: .04em; }
.hero h1 { color: #111; font-size: 32px; line-height: 1.3; margin: 10px 0 6px; }
.hero .sub { font-size: 18px; color: #333; margin: 0 0 16px; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid #ccc; border-radius: 3px; background: #fff; color: #222; font-size: 13px; white-space: nowrap; }
.chip b { color: #111; font-weight: 600; }
.chip.link { background: #111; border-color: #111; color: #fff; text-decoration: none; }
.chip.link:hover { text-decoration: underline; }
.toc { max-width: 1000px; margin: 18px auto 0; padding: 0 24px; }
.toc-inner { background: #fafafa; border: 1px solid var(--line); border-radius: 3px; padding: 12px 16px; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 2px 20px; font-size: 14px; }
.toc-inner a { padding: 3px 0; color: #333; text-decoration: none; }
.toc-inner a:hover { text-decoration: underline; }
main { max-width: 880px; margin: 18px auto 60px; padding: 0 24px; }
main > blockquote:first-child { margin: 12px 0 28px; padding: 12px 16px; border-left: 2px solid #999; background: #fafafa; color: #222; font-size: 15.5px; }
main h2 { color: #111; font-size: 22px; line-height: 1.4; margin: 40px 0 12px; padding-bottom: 6px; border-bottom: 1px solid var(--line); }
main h3 { color: #111; font-size: 17px; line-height: 1.5; margin: 24px 0 8px; }
main p { margin: 10px 0; font-size: 15.5px; }
main strong { color: #111; font-weight: 600; }
main ul, main ol { padding-left: 22px; margin: 8px 0; }
main li { margin: 4px 0; font-size: 15.5px; }
main hr { border: none; border-top: 1px solid var(--line); margin: 32px 0; }
main blockquote { margin: 14px 0; padding: 8px 14px; border-left: 2px solid #bbb; background: #fafafa; }
main code { font-family: Consolas, "SFMono-Regular", Menlo, monospace; font-size: 13px; background: #f2f2f2; color: #111; padding: 1px 4px; border-radius: 2px; word-break: break-word; }
main pre { background: #f5f5f5; color: #111; padding: 12px 14px; border: 1px solid var(--line); border-radius: 3px; overflow-x: auto; }
main pre code { background: transparent; padding: 0; }
main table { display: block; width: 100%; overflow-x: auto; border-collapse: collapse; margin: 14px 0; font-size: 14px; line-height: 1.65; background: #fff; border: 1px solid #999; }
main th, main td { border: 1px solid #999; padding: 6px 10px; text-align: left; vertical-align: top; }
main th { background: #f2f2f2; color: #111; font-weight: 600; white-space: nowrap; }
main td:first-child { color: #111; }
main img { display: block; width: 100%; height: auto; margin: 20px 0 6px; border: 1px solid #ccc; }
main p:has(> em:only-child) { text-align: center; margin: 4px 0 20px; }
main p > em:only-child { font-style: normal; color: #555; font-size: 13px; }
footer { border-top: 1px solid var(--line); background: #fff; padding: 20px 24px 28px; text-align: center; color: #555; font-size: 13px; }
footer a { color: #111; }
@media (max-width: 640px) { .topbar nav { display: none; } main p, main li { font-size: 15px; } }
@media print { .topbar, .toc { display: none; } main { max-width: none; padding: 0; } }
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
