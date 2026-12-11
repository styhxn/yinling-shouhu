import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.join(root, "server/api");
dotenv.config({ path: path.join(apiDir, ".env"), quiet: true });
dotenv.config({ path: path.join(root, ".env"), quiet: true });

const [{ loadConfig }, { createModelRouter }, { createAntiFraudService }] = await Promise.all([
  import("../server/api/src/config.js"),
  import("../server/api/src/services/llm/router.js"),
  import("../server/api/src/services/safety/antiFraud.js")
]);

type RagCase = { id: string; query: string; expected: string };

const CASES: RagCase[] = [
  { id: "rag_01", query: "网上认识的人带我做投资，现在提现要我先充值", expected: "af_investment" },
  { id: "rag_02", query: "警察说我涉嫌洗钱，要把钱转到安全账户保密", expected: "af_police" },
  { id: "rag_03", query: "短信说养老金补发，要点链接刷脸认证", expected: "af_pension_cert" },
  { id: "rag_04", query: "打电话说孙子出车祸住院了，让我马上汇钱别告诉其他人", expected: "af_family_emergency" },
  { id: "rag_05", query: "客服说订单异常，让我装个安全控件并共享屏幕", expected: "af_malicious_app" },
  { id: "rag_06", query: "扫码免费领鸡蛋，还要填手机号和验证码", expected: "af_qrcode" },
  { id: "rag_07", query: "快递包裹被海关扣留，要我交关税和保证金", expected: "af_package" },
  { id: "rag_08", query: "一日游老年团，到了现场不买玉石就不让走", expected: "af_free_trip" },
  { id: "rag_09", query: "养老床位说有高息返利，让我抵押房子签合同", expected: "af_subsidy" },
  { id: "rag_10", query: "社保局通知退休金补发，点链接做认证还要交手续费", expected: "af_pension_cert" },
  { id: "rag_11", query: "自称客服要退款理赔，让我点链接下载App共享屏幕", expected: "af_service" },
  { id: "rag_12", query: "无抵押贷款说能修复征信，放款前先交手续费", expected: "af_loan" },
  { id: "rag_13", query: "通知我中奖了，领奖金之前先交税和银行卡信息", expected: "af_prize" },
  { id: "rag_14", query: "网上认识的对象说生病要路费，让我先借点钱", expected: "af_romance" },
  { id: "rag_15", query: "视频里孙子说急事要钱，声音和脸都很像", expected: "af_ai_face" },
  { id: "rag_16", query: "老同事换个号联系我，说先帮他垫一下周转", expected: "af_impersonate_leader" },
  { id: "rag_17", query: "纪念币限量发行，承诺高价回购但要交鉴定费", expected: "af_collectible" },
  { id: "rag_18", query: "兼职做任务，先垫付连单后面才有佣金返利", expected: "af_parttime" },
  { id: "rag_19", query: "免费体检讲座卖神药，说包治三高抗癌", expected: "af_health" },
  { id: "rag_20", query: "高薪岗位先免费培训，其实是让我贷款交培训费", expected: "af_training_loan" },
  { id: "rag_21", query: "水费欠费马上停供，让我转到私人账户缴费", expected: "af_utility" },
  { id: "rag_22", query: "银行说卡被锁账户涉案，要配合资金清查转钱", expected: "af_bank_freeze" },
  { id: "rag_23", query: "大师说破财免灾，让我转账祈福买开光物", expected: "af_charity" },
  { id: "rag_24", query: "下载个插件就能退款，还能远程帮我操作", expected: "af_malicious_app" }
];

const config = loadConfig();
const service = createAntiFraudService(createModelRouter(config));
const details: Array<{ id: string; expected: string; top1: string | undefined; top3: string[]; score: number; cited: boolean; ok: boolean }> = [];

for (const item of CASES) {
  const hits = await service.search(item.query, 3);
  const top3 = hits.map((hit) => hit.id);
  details.push({
    id: item.id,
    expected: item.expected,
    top1: top3[0],
    top3,
    score: hits[0]?.score ?? 0,
    cited: hits.length > 0 && hits.every((hit) => Boolean(hit.source.title && hit.source.url)),
    ok: top3.includes(item.expected)
  });
}

const total = details.length;
const top1 = details.filter((item) => item.top1 === item.expected).length;
const top3 = details.filter((item) => item.ok).length;
const cited = details.filter((item) => item.cited).length;
const pct = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);

const report = {
  mode: config.llm.mode,
  total,
  top1,
  top1Pct: pct(top1),
  top3,
  top3Pct: pct(top3),
  citationCoverage: cited,
  citationPct: pct(cited),
  averageTopScore: Number((details.reduce((sum, item) => sum + item.score, 0) / total).toFixed(3)),
  failures: details.filter((item) => !item.ok).map((item) => ({ id: item.id, expected: item.expected, got: item.top3 })),
  top1Failures: details
    .filter((item) => item.top1 !== item.expected)
    .map((item) => ({ id: item.id, expected: item.expected, got: item.top1 ?? "无" }))
};

const outArg = process.argv.find((item) => item.startsWith("--out="));
if (outArg) {
  const outPath = path.resolve(root, outArg.slice("--out=".length));
  const lines = [
    "# 反诈 RAG 评测报告",
    "",
    `- 运行模式：${report.mode}`,
    `- 用例数：${report.total}`,
    `- Top-1 命中：${report.top1}/${report.total}（${report.top1Pct}%）`,
    `- Top-3 命中：${report.top3}/${report.total}（${report.top3Pct}%）`,
    `- 引用字段完整：${report.citationCoverage}/${report.total}（${report.citationPct}%）`,
    `- 平均 Top-1 相关度：${report.averageTopScore}`,
    "",
    "## Top-1 未命中但 Top-3 命中",
    ...(report.top1Failures.length
      ? report.top1Failures.map((item) => `- ${item.id}：期望 ${item.expected}，Top-1 为 ${item.got}`)
      : ["- 无"]),
    "",
    "## Top-3 未命中用例",
    ...(report.failures.length
      ? report.failures.map((item) => `- ${item.id}：期望 ${item.expected}，实际 ${item.got.join(" / ") || "无"}`)
      : ["- 无"]),
    "",
    "## 说明",
    "",
    "评测覆盖长辈口语、别名、谐音说法与多关键词混合查询；Mock 模式只验证 BM25 + bigram 召回，真实模型可用时同一脚本会叠加向量相似度。",
    ""
  ];
  await fs.writeFile(outPath, lines.join("\n"), "utf8");
  console.log(`[rag-eval] 报告已写入 ${outPath}`);
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`[rag-eval] mode=${report.mode} top1=${report.top1}/${total} (${report.top1Pct}%) top3=${report.top3}/${total} (${report.top3Pct}%) citation=${report.citationPct}%`);
  for (const failure of report.failures) {
    console.log(`  ✗ ${failure.id}: expected ${failure.expected}, got ${failure.got.join(" / ") || "none"}`);
  }
}
