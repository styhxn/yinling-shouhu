# 脚本说明

服务器端部署与发布脚本不在这里，统一收在 `ops/`（`ops/deploy.sh` 服务器部署、`ops/release.sh` 本机一键发布）；这个目录只放日常开发与评测脚本。

> 消歧：`sync-frontend-shared.mjs` 会把 `packages/shared` 的契约同步到 `frontend/shared`，让前端可以单独交接；重复内容以 `packages/shared` 为准。

## 日常用

| 脚本 | 用途 | 用法 |
|---|---|---|
| `start-demo.bat` | 本机一键起演示环境（后端 3100 + 前端 5173，自动开浏览器） | 双击 |
| `visual-shot.mjs` | 无头浏览器批量截图，改动后看效果用 | `node scripts/visual-shot.mjs`；加 `SHOT_SET=docs` 输出文档用图 |

## 质量与评测

| 脚本 | 用途 | 用法 |
|---|---|---|
| `eval.ts` | 能力评测：按用例跑一遍，记录命中与延迟 | `npm run eval` |
| `rag-eval.ts` | 反诈检索评测：Top-1 / Top-3 命中率与引用完整度 | `npm run eval:rag` |
| `reset-demo.ts` | 把演示数据恢复到初始状态（清空对话、提醒、留言） | `npm run reset:demo -- --yes` |

## 维护

| 脚本 | 用途 | 用法 |
|---|---|---|
| `export-schema.ts` | 从代码导出数据库结构，生成 `docs/技术/schema*.sql` | `npm run db:schema` |
| `sync-frontend-shared.mjs` | 把共享类型同步到前端目录（发布前自动跑） | `npm run sync:frontend-shared` |

## 约定

- 新脚本放这里，别丢在根目录；文件名用英文小写加连字符。
- 需要频繁使用的，在根 `package.json` 里登记一条命令，别让人记脚本路径。
- 会改数据或写文件的脚本，必须有 `--yes` 之类的确认开关，默认拒绝执行。
