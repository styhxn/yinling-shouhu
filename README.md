# 银龄守护

> 会倾听，也会守护的江苏长辈 AI 陪伴系统。

长辈不会用网页菜单，也不愿意麻烦子女。所以我们把入口做成一块「陪伴屏」：字大、能说话、四个大按钮（吃药 / 防骗 / 吃饭 / 找不到家）。家人用普通网页设置健康档案、收告警、看简报。中间由 Agent 做「主脑」——页面只是入口，理解、规划、调工具、解释、主动守护都交给它。

**三件事是别人没做的**：把 Agent 的决策过程摊开给家人看（不是黑箱）；反诈结论必须附原文证据，模型不得凭空下判断；长辈的口述与记忆进模型之前先检索、再生成，不编造过去。

## 60 秒了解

| 想看什么 | 去哪里 |
|---|---|
| 直接体验 | <https://yinling.yuanxusoftware.top> · 家人：手机号 `13800001234` + 验证码 `123456`；长辈：演示入口一键进入 |
| 评委看什么 | [评审导览](评审导览.md)：六个评分维度分别对应哪段代码、哪份文档 |
| 技术文档 | [docs/评审材料/技术文档.pdf](docs/评审材料/技术文档.pdf)（16 页，覆盖官网七部分 + 创新点） |
| 作品介绍 | 在线版 <https://yinling.yuanxusoftware.top/intro/> · 源文件 [docs/评审材料/作品介绍文档.md](docs/评审材料/作品介绍文档.md) |
| 现场怎么演示 | [docs/产品/演示脚本.md](docs/产品/演示脚本.md) |

## 技术骨架

| 层 | 做什么 | 位置 |
|---|---|---|
| 界面 | React 18 + Vite 6 + TypeScript，22 个页面，适老化与无障碍，流式对话渲染 | `frontend/src/ui/` |
| AI 接入层 | Fastify 5 + TypeScript + zod：鉴权、SSE / WebSocket、Agent 运行时、工具调用、RAG、存储双轨 | `server/api/src/` |
| 工具开放 | MCP Server，把天气、用药、反诈、定位、围栏开放给外部 AI 助手 | `server/mcp/` |
| 共享契约 | 同一份 zod schema 与类型，前后端不各写一份 | `packages/shared/` |
| 适配层 | 硬件 / 云能力接口与 Mock，换供应商只改这一层 | `packages/adapters/` |

存储双轨：本地与离线用 SQLite，零配置即跑；生产与答辩用 MySQL 8，同一份迁移与业务代码（`server/api/src/store/`）。

## 目录结构

按「评委读仓库的顺序」排列，不是按技术分层排列：

```
work/
├── README.md                先看这个：是什么、怎么跑、团队
├── 评审导览.md              评分维度 → 代码与文档证据（答辩前一晚看这一页）
├── CHANGELOG.md             按周的开发历程
├── frontend/                作品主体：浏览器端全部界面与交互
│   ├── src/ui/              页面、组件、状态、样式、语音
│   ├── shared/              浏览器端内置的契约类型（可独立交接）
│   └── third-party/dh-live/ 第三方数字人运行时（不改上游代码，构建时复制到 /dh-live）
├── server/                  AI 接入层，只做接口与智能，不承担页面
│   ├── api/                 业务接口、Agent、RAG、安全、存储
│   └── mcp/                 对外暴露能力的 MCP 工具服务
├── packages/                跨层共享：契约（shared）与适配（adapters）
├── docs/                    文档，入口见 docs/README.md
│   └── 评审材料/             对外交付物：技术文档、作品介绍、配图、答辩幻灯
├── scripts/                 开发与评测脚本，用法见 scripts/README.md
└── ops/                     部署与运维：一键部署、发布、容器、Nginx
```

## AI 能力与代码位置

| 能力 | 实现 |
|---|---|
| Agent 规划 / 工具调用 / 轨迹 | `server/api/src/services/agent/runtime.ts`、`runner.ts`、`tools.ts` |
| 反诈研判（规则 + 模型证据链） | `server/api/src/services/safety/antiFraud.ts`、`scamAI.ts` |
| 反诈演练与六维报告 | `server/api/src/services/safety/roleplay.ts` |
| 记忆访谈 / 画像 / 故事 | `server/api/src/services/memory/` |
| 主动守护（告警研判、当日简报） | `server/api/src/services/agent/proactive.ts`、`brief.ts` |
| 饮食与用药安全 | `server/api/src/services/diet/`、`medication/` |
| 模型接入与降级 | `server/api/src/services/llm/router.ts`（失败自动回退规则引擎） |
| MCP 工具 | `server/mcp/src/index.ts` |

评测口径与基线见 [评测报告](docs/评测/评测报告.md)、[RAG 评测报告](docs/评测/RAG评测报告.md)；本地可跑 `npm run eval`、`npm run eval:rag`。

## 运行

要求 Node 22.5+（推荐 24）。在仓库根目录：

```bash
npm ci
npm run dev          # 前端 http://localhost:5173，接口 http://localhost:3100
```

没有模型 Key 时自动走 Mock，主流程照常可跑。接真实模型（OpenAI 兼容网关）在 `server/api/.env` 里配置：

```bash
LLM_MOCK=0
QWEN_API_KEY=<your-key>
QWEN_BASE_URL=https://moma.cmecloud.cn/v1
QWEN_MODEL=qwen/qwen3.5-plus
QWEN_ENABLE_THINKING=0   # 长辈对话关掉思考，首字延迟从 ~25s 降到 ~1.6s
```

环境变量清单见 [server/api/.env.example](server/api/.env.example)。视觉与向量模型当前未订阅，相关功能自动回退或提示人工核实，边界在技术文档「已知限制」里写明。

> 语音播报在 HTTP / HTTPS 下都可用；**语音输入必须 HTTPS 或 localhost**。Chrome 在国内可能连不上语音服务，优先用 Edge。

## 部署

服务器（Alibaba Cloud Linux 3 / RHEL 8+ / Debian 12+，root）在仓库根目录：

```bash
bash ops/deploy.sh          # 首次：装 Node + MySQL，生成密钥，systemd 托管，等 /ready
bash ops/release.sh all -y  # 日常：校验 → 打包 → 上传 → 远程部署
bash ops/deploy.sh ai       # 配置真实模型（Key 只写 /etc/yinling/yinling.env）
```

`bash ops/deploy.sh --help` 可看 `status` / `logs` / `backup` / `restart` / `stop`。域名、证书、备份与回滚细节见 [部署文档](docs/技术/部署.md)。容器方式：`docker compose -f ops/docker-compose.yml up -d --build`。

## 工程约定

- **分层**：`frontend` 只管界面与交互；业务规则、数据访问全在 `server/api`。跨端类型放 `packages/shared`，禁止两边各写一份。
- **依赖方向**：`server/*` 可以依赖 `packages/*`，反过来不行；`packages` 之间不允许循环依赖。
- **第三方**：外部代码放 `third-party/`，不直接改上游实现；需要调整行为时在上层包一层适配。
- **样式**：颜色、字号、间距走 CSS 变量，不在组件里硬编码色值；断点与动效降级见 [设计方向](docs/产品/设计方向.md)。
- **文案**：面向长辈与评委的界面文案不带术语与英文；技术细节留在注释和文档里。
- **校验门槛**：`npm run verify`（构建 → 类型检查 → 测试）必须全绿再提交。Windows 下 vitest 并发写系统临时目录会报 EPERM，用 `TMPDIR="$PWD/.tmp-vitest" npm run verify`。
- **提交**：Conventional Commits，详见 [提交规范](docs/参考/提交规范.md)。

当前基线：后端 202 项通过 / 2 项跳过，前端 27 项通过；CI 在 push 与 PR 时跑同一套，并额外跑 Mock 模式评测。

## 团队信息

- 队伍名称：碎碎冰
- 参赛成员 UID：1730335
- 学校：南京传媒学院
- 提交联系人手机号：15262541251
- 指导教师：孙浩

## 文档与其他

- [文档索引](docs/README.md)：评审路径与开发路径两条线
- [参赛提交清单](docs/参考/参赛提交清单.md)：要交哪些材料、各自在哪、怎么自查
- [开发历程](CHANGELOG.md)：按周记录做了什么、为什么这么做
- [第三方开源声明](THIRD_PARTY_NOTICES.md)：DH_live 数字人资源（MIT）

> 已确认 `.env`、`master.key`、`server/api/data/`（含 `uploads/`）均未入库。数字人静态资源来自 DH_live（MIT）；示例头像仅用于比赛演示，商业使用需遵循上游授权。
