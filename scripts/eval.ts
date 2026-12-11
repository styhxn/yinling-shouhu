import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.join(root, "server/api");

dotenv.config({ path: path.join(apiDir, ".env"), quiet: true });
dotenv.config({ path: path.join(root, ".env"), quiet: true });
process.chdir(apiDir);

const [
  { loadConfig },
  { createDb },
  { createMysqlClient, createSqliteClient },
  { createModelRouter },
  { loadOrCreateMasterKey },
  { runEvaluation }
] = await Promise.all([
  import("../server/api/src/config.js"),
  import("../server/api/src/store/db.js"),
  import("../server/api/src/store/sql.js"),
  import("../server/api/src/services/llm/router.js"),
  import("../server/api/src/services/crypto.js"),
  import("../server/api/src/services/eval.js")
]);

const config = loadConfig();
const masterKey = config.masterKeyB64
  ? Buffer.from(config.masterKeyB64, "base64")
  : loadOrCreateMasterKey({ dataDir: config.dataDir });
if (masterKey.length !== 32) throw new Error("invalid_master_key");

const moduleArg = process.argv
  .find((item) => item.startsWith("--module="))
  ?.slice("--module=".length);
const modules = moduleArg
  ? moduleArg
      .split(",")
      .map((item) => item.trim())
      .filter(
        (item): item is "scam" | "story" | "agent" | "care" =>
          item === "scam" || item === "story" || item === "agent" || item === "care"
      )
  : undefined;

const sql =
  config.db.driver === "mysql"
    ? createMysqlClient({
        connectionString: config.db.url,
        max: config.db.poolMax,
        ssl: config.db.ssl
      })
    : createSqliteClient(config.dbPath);
const db = await createDb(sql, { masterKey, seed: config.demoMode });
try {
  const report = await runEvaluation({
    db,
    modelRouter: createModelRouter(config),
    ...(modules && modules.length > 0 ? { modules } : {})
  });

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`评测运行 ${report.runId} · 模式 ${report.mode}`);
    for (const module of report.modules) {
      console.log(
        `- ${module.module}: ${module.passed}/${module.total} 通过 (${module.passRate}%) · ${module.durationMs}ms`
      );
      for (const [key, value] of Object.entries(module.metrics)) {
        console.log(`    ${key}: ${value}`);
      }
      for (const failure of module.failures) {
        console.log(`    ✗ ${failure.id}: ${failure.reasons.join("；")}`);
      }
    }
    console.log(
      `总体：${report.overall.passed}/${report.overall.total} 通过 (${report.overall.passRate}%)`
    );
  }

  const minPass = Number(process.env.EVAL_MIN_PASS ?? 80);
  if (report.overall.passRate < minPass) process.exitCode = 1;
} finally {
  await db.close();
}
