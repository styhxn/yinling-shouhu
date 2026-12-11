# 银龄守护（原智伴银龄）

> 会倾听，也会守护的江苏长辈 AI 陪伴系统。
> 长辈用「陪伴屏」：大按钮、能说话、按一下就有人管；家人用网页：设置健康档案、看告警和简报。
> 以 Agent 为“主脑”：页面是入口，AI 负责理解、计划、调工具、解释与主动守护。

本仓库为“本地优先 + 可选云端”的前后端分离工程：`frontend/`（React + Vite，可独立交接）、`apps/api`（Fastify + TypeScript）、npm workspaces monorepo。现有能力包括适老化界面、Agent 工具调用、反诈鉴定与演练、记忆故事、用药照护、家人协同、MCP 工具与生产部署。存储支持双轨：SQLite 零配置本地/离线运行，MySQL 8 用于生产与答辩。

## 目录结构

```
work/
├── frontend/            浏览器端（React + Vite），可独立交接
├── apps/
│   ├── api/             后端服务（Fastify + TypeScript）
│   └── mcp-server/      对外暴露能力的 MCP 工具服务
├── packages/
│   ├── shared/          前后端共享的类型与常量
│   └── adapters/        存储与外部服务的适配层
├── vendor/dh-live/      第三方数字人运行时（构建时复制到 /dh-live，不改上游代码）
├── docs/                文档，分类与用途见 docs/README.md
├── scripts/             开发、评测、维护脚本，用法见 scripts/README.md
├── deploy/              服务器部署配置（nginx 站点与证书步骤）
├── deploy.sh            服务器端部署：安装依赖、迁移、systemd、备份
└── release.sh           一键发布：校验 → 打包 → 上传 → 远程部署
```

## 工程约定

- **分层**：`frontend` 只管界面与交互，业务规则与数据访问都在 `apps/api`；跨端类型放 `packages/shared`，禁止两边各写一份。
- **依赖方向**：`apps/*` 可以依赖 `packages/*`，反过来不行；`packages` 之间不允许循环依赖。
- **提交**：遵循 Conventional Commits，详见 [提交规范](docs/参考/提交规范.md)。
- **校验门槛**：`npm run verify`（构建 → 类型检查 → 测试）必须全绿再提交；CI 在 push 与 PR 时跑同一套，并额外跑 Mock 模式下的评测。
- **配置**：环境变量以 `.env.example` 为准，新增变量必须同步补齐说明；除 `.env.example` 外的 `.env*` 一律不入库。
- **样式**：颜色、字号、间距统一走 CSS 变量，不在组件里硬编码色值；断点与动效降级规则见 [设计方向](docs/产品/设计方向.md)。
- **第三方**：外部代码放 `vendor/`，不直接改上游实现；需要调整行为时在上层包一层适配。
- **文案**：面向长辈与评委的界面文案不带术语与英文，技术细节留在注释和文档里。

## 当前进度

- 后端 W1–W6 已完成：Agent + 工具调用、反诈 RAG/图片鉴定/冷静期、记忆访谈与故事、电子围栏/越界告警/寻人海报、用药计划/拍照识药/服药日志、家人简报、反诈角色演练、WebSocket 鉴权与按长辈过滤。
- 前端已重构为「水韵江苏」视觉：角色页、今日首页、故事、健康、守护、家人简报；聊天降为右上角「小助手」。
- W4 已补齐：反诈演练（六维报告）、故事书导出（可打印 HTML）、MCP Server、生产静态托管与 Docker 部署。
- W5 深化：
  - 反诈从规则升级为「规则 + 模型证据链」，模型引文必须逐字出现在原文，失败自动回退规则引擎。
  - 反诈演练话术由模型动态生成，报告附原话证据、手法统计与个性化下一步；危险链接/手机号自动拦截。
  - Agent 新增记忆检索与 citations，回答过去经历前先检索长辈口述，不编造。
  - 记忆访谈支持老照片开场与动态追问，结束后自动提炼标题/摘要/人物/地点。
  - 故事生成增加逐字引语校验与「口述依据」元数据，导出纪念册附原话与口述要点保留率。
  - 新前端挂载实时 WebSocket：位置共享、越界告警、家人确认自动同步，断线指数退避重连。
  - 工程加固：CORS 白名单、分桶限流、Secure Cookie 配置、CSP、保留期清理、索引与无障碍细节。
- W6「AI 主脑」：
  - 新增统一 Agent Runtime：按任务规划只读工具、执行、生成结构化决策并落库，支持计划/工具/结果/决策全链路轨迹。
  - 首页改为 AI 今日简报：结合用药、天气、位置、记忆画像生成带优先级和依据的行动建议，按天缓存。
  - 安全告警触发守护 Agent 异步研判，自动回写可能原因、风险等级、升级建议与下一步，家人端实时可见。
  - 聊天、首页简报、守护告警统一展示「AI 决策轨迹」，可解释但只展示结构化依据，不暴露原始思维链。
  - 记忆画像从口述中提炼人物、地点、习惯、偏好与沟通注意点，进入聊天系统提示和简报。
  - 陪伴 / 守护 / 家人三类 Agent 使用不同提示词与工具子集；新增 Agent 轨迹评测（任务成功、工具覆盖、升级准确、轨迹完整）。
- W7「工程存储」：
  - 新增 `SqlClient` 驱动抽象，仓储层全部异步化，SQLite 与 MySQL 8 共用一份迁移和业务代码。
  - 生产/答辩使用 MySQL 8，`deploy.sh` 以 systemd 托管；反诈语义检索改为进程内 embedding + 关键词融合，不再依赖数据库向量扩展（未订阅向量模型时自动退化为关键词融合，并记住失败不再重复请求外部接口）。
  - 新增 MySQL 集成测试，覆盖共享迁移、演示种子、核心仓储与重复执行；`docs/schema.sql` 与 `docs/schema.mysql.sql` 均由迁移代码生成。
- W8「实用照护」：
  - 首页改为「长辈陪伴屏」：大字号、四个大按钮（吃药 / 防骗 / 吃饭 / 找不到家）、语音对话，不再要求长辈浏览网页菜单；家人端继续用网页做设置和查看。
  - 新增健康档案（慢病、过敏、饮食备注、家庭住址），家人可维护，饮食与回家功能直接使用。
  - 新增饮食 AI：按慢病与用药生成一日三餐，逐道菜做规则校验；“这个能吃吗”先由规则判风险，再由模型用大白话解释，模型不得推翻规则结论。
  - 新增用药安全：药-食、药-药相互作用与漏服建议，随 `/api/medications` 一起返回。
  - 新增“一键回家”：根据最后一次定位计算距离与方向，创建 `help_home` 紧急告警、给家人发 SOS 站内消息，并给出“原地等家人”的安全指引。
  - 接入真实 Qwen 模型（OpenAI 兼容网关），统一关闭 thinking 降低延迟；Agent 聊天、反诈、饮食、故事均走真实模型，失败自动回退规则引擎。
- W9「真实账号」：
  - 家人端改为手机号 + 短信验证码登录（演示环境固定 `123456`，验证码存 HMAC 哈希、5 分钟过期、限次）；长辈端免密，用家人生成的 6 位一次性绑定码进入。
  - 一个家人账号可创建并绑定多位长辈，顶栏可切换当前长辈；绑定码可重新生成、复制链接；保留比赛演示入口。
  - 界面称呼统一为「长辈 / 家人」，内部 `elder` 标识与接口字段保持不变。
- W10「语音可用性」：  - 语音识别修复手动结束不返回、长句只保留最后一段、静音丢内容等问题；错误区分权限、网络、HTTPS、无麦克风等场景。
  - 语音播报加强长文本分句与 Chrome 15 秒中断保护，自动播报被拦截时排队到首次点击再播。
  - 家人留言、用药提醒、安全告警到达长辈端时自动语音播报；语音开关由无障碍工具条统一控制。
  - 语音识别改用多候选 + 领域词打分，识别完成后先回填输入框并提示“已识别，请确认”，不再自动发送；HTTP 地址直接提示“语音输入需 HTTPS 或 localhost”。
  - 无障碍工具条可选中文音色（如 Huihui / Yaoyao / Kangkang），选择后立即试听并记住偏好。
  - 修复多轮对话后输入框被遮挡：聊天面板补全 flex 布局基础样式，消息列表独立滚动、输入区固定可见。
  - 安全收口：演示登录仅允许长辈/家人；`/mock/emit` 仅演示模式且需登录；旧版单人接口统一要求登录；登录/绑定使用更严格的限流桶。
  - 新增一键重置演示数据（`/api/admin/reset-demo` 与 `npm run reset:demo`）；真实模型全部失败时自动回落本地兜底，演示不中断。
- W11「功能与展示打磨」：
  - 小助手首页新增今日上下文：用药、位置安全、最近回忆、未读家人留言和动态问题，不再是一块空白对话框。
  - 陪伴屏新增家人留言提醒：新留言到达时可朗读、可「知道了」，窄屏布局与无障碍入口不再挡住语音主按钮。
  - 家人概览增加「需要关注」状态、待确认事项前移、快捷回复和周报依从率可视化；演示种子补齐近 6 天用药记录，周报从 10% 提升到 86% 的可讲数据。
  - 反诈鉴定增加一键示例与「先记住这三句话」，反诈演练增加上场提示与快捷回应；演示流程更顺，不用现场打字。
- W12「安全收口与照护闭环」：
  - 上传文件移入私有数据目录，只通过带鉴权的 `GET /api/uploads/:id` 读取（归属校验 + `cache-control: private` + `nosniff`），不再公开静态托管；照片类上传限定用途白名单与尺寸上限。
  - 下线共用全局 store 的旧单人接口，避免跨账号读写；WebSocket 对无 `elderId` 的事件不再向非管理员广播；SSE 断连时回收监听器。
  - 会话过期不再静默失败：HTTP 401 与 WS 4401 统一广播，清空登录态、提示「登录已过期」并回到入口页。
  - Agent 改为逐 token 真流式上屏，系统提示带上当前时间与当前身份；新增「查看家人留言」「用药打卡明细」工具；提示词禁止承诺系统做不到的动作（定闹钟、打电话、发消息）。
  - 一键回家按位置幂等（5 分钟内同一地点不重复告警）；冷静期到期后返回 409 并标记 `expired`，家人确认同步回写冷静期状态。
  - 新增血压/血糖记录闭环：长辈端测量 → `vital_records`（SQLite/MySQL 双迁移）→ 家人端健康档案展示与补录 → Agent 通过 `get_health_records` 读取。
  - 新增家人端「照护设置」：用药计划增删改与漏打卡补记、安全区域新增/编辑/暂停/删除；围栏圆心统一按 `[经度, 纬度]` 校验，`?all=1` 让已暂停区域仍可管理。
  - 演示种子改为「平静且可讲」：位置在家、历史越界已处理、留一条待确认转账与三条血压记录；`npm run reset:demo` 一键回到该状态。
  - 无障碍细节：弹窗焦点收敛（Tab 循环 + Esc 关闭 + 初始焦点）、Toast 可手动关闭、朗读中显示「正在朗读，点按停止」、离开页面自动释放麦克风与播报、窄屏触控目标 ≥ 40–44px。
  - 评测口径修正：虚假贷款「放款前先交手续费」按国家反诈知识库上调为 `high`（规则引擎与模型一致）；「冒充客服 + 陌生链接」允许 `medium|high`；守护 Agent 必须给 1–3 条下一步动作。Mock 与真实模型均为 15/15。
  - 上传文件纳入保留期清理（`RETENTION_UPLOAD_DAYS`，默认 30 天）：只删已过期的、且不再被记忆相册 / 用药照片 / 反诈截图 / 寻人海报引用的记录，并同步删除磁盘文件；每日清理改为正确 `await`，异常会被记录。
  - 测试：新增生命体征、用药日志去重、围栏顺序与暂停、回到围栏提醒、上传鉴权与保留期清理、天气契约、冷静期到期等用例，后端 119 项通过。
- W13「清理与接通」：
  - 清除 14 个不可达旧页面（含假二维码绑定、emitMock 模拟呼救/跌倒）与 4 个死组件、4 个孤儿 state；下线 10 个未注册后端路由及旧版 LLM 客户端，避免评审看到「假功能」。`/qa/ask` 仍作为需登录的兼容端点保留。
  - 新增真实设置页 `/elder/settings`、`/family/settings`：账号信息、字号 / 语速 / 音色 / 高对比度偏好、退出登录，全部基于现有 API 与本地持久化。
  - 全站按页懒加载；无障碍新增高对比度模式；紧急呼救加 3 秒可取消倒计时；故事页支持打印 / 另存为 PDF。
  - SSE 解析修复：多行 data、CRLF、注释心跳、流末尾无空行的最后一块不再丢事件，并补 11 项单元测试。
  - 家人登录短信通道可插拔（`SMS_PROVIDER=webhook` + HMAC 签名），未配置仍返回 `503 sms_not_configured`；天气增加免密钥 Open-Meteo 真实数据源，测试环境默认不访问外网。
  - 反诈知识库从 12 条扩到 24 条，新增口语别名与查询扩展，无向量模型时也能召回「杀猪盘」「养老金补发」等说法。
  - 新增 GitHub Actions CI（typecheck / build / test / eval）与短信、天气、反诈检索、SSE 共 30+ 项测试；技术文档 PDF 已生成（15 页，覆盖官网七部分 + 创新点）。
- 数字人静态资源来自 DH_live（MIT）；示例头像仅用于比赛演示，商业使用需遵循上游授权。
- 待办：视觉/向量模型订阅（药盒拍照、图片反诈、语义检索）、真实短信网关与稳定 HTTPS 域名、演示视频、团队信息补全。

## 文档

- [项目概述](docs/产品/项目概述.md)：定位、四个闭环、技术栈、实现范围与边界（答辩速览）。
- [开发设计文档](docs/技术/开发设计文档.md)：产品定位、模块规格、AI 方案、总体架构、28 天排期与比赛材料。
- [设计方向](docs/产品/设计方向.md)：水韵江苏色板、字体、信息架构与反 AI 味规范。
- [接口契约](docs/技术/接口契约.md)：前后端唯一接口基线（字段、SSE 事件、错误码、权限）。
- [前端开发文档](docs/技术/前端开发文档.md)：页面、组件、状态、流式渲染、适老化。
- [后端开发文档](docs/技术/后端开发文档.md)：数据层、Agent、RAG、安全、位置、用药、部署。
- [评测报告](docs/评测/评测报告.md)：反诈、故事、Agent 的指标定义与基线。
- [部署与在线演示](docs/技术/部署.md)：systemd + MySQL 一键部署、本地预演、Nginx、数据库初始化、数据备份。
- [演示脚本](docs/产品/演示脚本.md)：5–8 分钟演示路径、体验账号与常见问题。
- [参赛提交清单](docs/产品/参赛提交清单.md)：GitHub、视频、PDF、在线演示与安全自查。
- [提交规范](docs/参考/提交规范.md)：Conventional Commits 与中文提交说明。
- [SQLite 表结构](docs/技术/schema.sql)：SQLite 建表 SQL（37 张表 + 25 个索引，含 `health_profiles`、`vital_records`、`auth_codes`、`elder_invites`，由迁移代码生成）。
- [MySQL 表结构](docs/技术/schema.mysql.sql)：MySQL 8 建表 SQL（38 张表含 `schema_migrations` + 27 个二级索引）。
- [MCP Server](apps/mcp-server/README.md)：把天气、用药、反诈、定位、围栏能力开放给外部 AI 助手。
- [第三方开源声明](THIRD_PARTY_NOTICES.md)：DH_live / 数字人示例资源说明。

## 启动

```bash
npm i
npm run dev
```

前端默认连接本地后端：`http://localhost:3100`。

> 语音播报在 HTTP/HTTPS 下都可用；**语音输入必须 HTTPS 或 localhost**，用 `http://服务器IP:3200` 打开时浏览器会禁用麦克风。演示可先建 SSH 隧道用 `http://localhost:33200` 访问线上服务，详见[部署文档](docs/部署.md#语音能力与-https重要)。Chrome 在国内可能无法连接语音服务，优先使用 Edge。

后端无可用模型 Key 时可用 Mock 模式：

```bash
LLM_MOCK=1 DEMO_MODE=1 npm run dev -w apps/api
```

接入真实模型（OpenAI 兼容网关，以 MoMA/Qwen 为例）：

```bash
LLM_MOCK=0
QWEN_API_KEY=<your-key>
QWEN_BASE_URL=https://moma.cmecloud.cn/v1
QWEN_MODEL=qwen/qwen3.5-plus
QWEN_ENABLE_THINKING=0   # 长辈对话关掉思考，首字延迟从 ~25s 降到 ~1.6s
```

`QWEN_ENABLE_THINKING`、`LLM_VISION_MODEL`、`LLM_EMBED_MODEL` 为可选项；当前订阅只包含文本对话与函数调用，视觉/向量模型会返回 `402 subscription_required`，相关功能会自动回退或提示人工核实。

账号登录：

- **家人**：`/login/family` 输入手机号和验证码。`DEMO_MODE=1` 时验证码固定为 `123456`（也提供一键演示入口）；非演示环境需接入短信服务，否则 `request-code` 返回 `503 sms_not_configured`。
- **长辈**：家人在「添加长辈」后获得 6 位绑定码，长辈打开 `/login/elder` 输入即可，绑定后免密。
- **比赛演示**：`POST /api/auth/demo-login`，body `{"role":"elder"}`，仍可使用预置演示账号。

环境变量见 [apps/api/.env.example](apps/api/.env.example)。

本地默认 SQLite，无需安装数据库。使用 MySQL 8 有两种方式：本机已安装 MySQL 时设置 `DB_DRIVER=mysql`、`DATABASE_URL=mysql://user:password@127.0.0.1:3306/yinling`；或直接启动 Compose（MySQL 8 + 应用）：

```bash
# 根目录 .env 至少设置 SESSION_SECRET 与 MYSQL_PASSWORD
docker compose up -d --build
```

### 服务器一键部署

服务器（Alibaba Cloud Linux 3 / RHEL 8+ / Debian 12+，root）在仓库根目录执行：

```bash
bash deploy.sh
```

脚本会自动校验 Node（低于 22.5 时安装 Node 24）与 MySQL 8，生成配置与安全密钥、按需备份、构建并启动 `yinling.service`，轮询 `/ready` 成功后输出访问地址；默认端口 `3200`，避免与同机 `3100` 服务冲突。更新版本时把新代码解压到任意目录，再执行 `bash deploy.sh` 即可（自动备份、迁移表结构、构建并重启）。配置真实 Qwen 模型执行 `bash deploy.sh ai`，Key 只写入 `/etc/yinling/yinling.env`。`bash deploy.sh --help` 可查看 `status`、`logs`、`backup`、`restart`、`stop` 等命令；详细说明见 [部署文档](docs/技术/部署.md)。

### 前端独立交接

`frontend/` 已内置契约类型，不依赖仓库内其他 workspace，可单独复制或压缩后：

```bash
cd frontend
npm install
npm run dev
```

交接说明、路由表与环境变量见 [frontend/README.md](frontend/README.md)。

### 生产构建

```bash
npm ci
npm run build
NODE_ENV=production SESSION_SECRET=change-me DEMO_MODE=1 npm run start -w apps/api
```

后端会同时托管 `frontend/dist` 并提供 SPA 回退。以上命令默认 SQLite；生产/答辩建议在服务器执行 `bash deploy.sh`（systemd + MySQL 8），详见 [部署文档](docs/技术/部署.md)。

### MCP Server

```bash
DEMO_MODE=1 LLM_MOCK=1 npm run dev -w apps/api   # 终端 1
npm run smoke -w apps/mcp-server                # 终端 2
```

### AI 评测

```bash
npm run eval                         # 反诈 + 故事 + Agent 轨迹全部用例
npm run eval -- --module=scam        # 只跑反诈
npm run eval -- --module=agent       # 只跑 Agent 轨迹
npm run eval -- --json               # 输出 JSON 报告（配 --silent 可去掉 npm 横幅）
```

评测使用 `eval_cases` / `eval_runs` 表保存用例与历史结果；当前 Mock 基线 15/15，真实模型结果可对比
`docs/评测报告.md` 中的指标。默认通过率低于 80% 时进程返回非 0，可用 `EVAL_MIN_PASS` 调整阈值。

### 演示数据重置

```bash
npm run reset:demo -- --yes          # 清空演示业务数据并重新 seed（需 DEMO_MODE=1）
curl -X POST -H "x-demo-reset-token: $DEMO_RESET_TOKEN" \
  http://127.0.0.1:3200/api/admin/reset-demo
```

重置会保留知识库与评测记录；登录会话仍有效，刷新页面即可看到新的演示数据。默认令牌 `change-me` 会被拒绝，部署脚本会自动生成随机令牌。

## 校验

```bash
npm run verify
```

> 安全相关默认值：CORS 白名单、分桶限流、`COOKIE_SECURE`、CSP 与数据保留期均已开启。
> 本地 HTTP 演示可设 `COOKIE_SECURE=0`；压测可设 `RATE_LIMIT_ENABLED=0`；生产 HTTPS 请保持默认安全值。

## 团队信息

- 队伍名称：碎碎冰
- 参赛成员 UID：1730335
- 学校：南京传媒学院
- 提交联系人手机号：15262541251
- 指导教师：待补充

> 已确认 `.env`、`master.key`、`apps/api/data/`（含其下的 `uploads/`）未被提交。
