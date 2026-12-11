# 银龄守护 · 国赛答辩 PPT 设计

## ① 画布与安全区
- 画布 1280×720，左右 padding 60，上下 padding 60；内容区 1160×600（y 60–660）
- 页脚固定 y=670：左侧「银龄守护 · 水韵江苏」，右侧页码
- 内容页统一 A3 页眉：主色顶条 + 标题，标题下 1px 贯通细线（全篇唯一视觉母题）

## ② 配色方案（学术蓝）
- 主色 #1E4FA8；深色 #0E3F8C；中色 #3D7BD9
- 浅色 #E8EFF8 / #F0F5FC；底色 #FFFFFF / #F7F9FC
- 正文 #1A2230，副文 #4A5568，辅助 #8B97A8；分隔 #D6DCE5
- 警示 #D9534F（单页≤3%）；数据黄 #FFC107（单页≤3%）；无金色

## ③ 字体系统
- 中文：思源黑体；西文：Times New Roman（仅封面英文长标题）
- 封面主标 64px；章节大数字 120px；页面主标 36px；卡片小标 26px；正文 22px；表格 18px；注释 14px

## ④ 视觉母题
- 主标题下贯通 1px #D6DCE5 细线；页脚左下统一标识；章节页统一大编号 + 标题 + 3 个要点

## ⑤ 配图清单
| 文件 | 用途 | 生成方式 | 真实内容 | 使用页 | 核对 |
| --- | --- | --- | --- | --- | --- |
| assets/kiosk.png | 长辈端证据 | material | 四按钮陪伴屏、今日简报、语音入口 | P4、P10 | 已核对 |
| assets/architecture.png | 架构证据 | material | 两端、API、Agent Runtime、双轨数据层 | P7 | 已核对 |
| assets/chat.png | 小助手证据 | material | 用药问答、决策轨迹入口 | P10 | 已核对 |
| assets/safety.png | 反诈证据 | material | 粘贴文字/截图/链接鉴定与三句话 | P9 | 已核对 |
| assets/family.png | 家人端证据 | material | 简报、待确认、消息、周报 | P13 | 已核对 |
| assets/story.png | 记忆证据 | material | 口述记忆与故事整理 | P15 | 已核对 |

## 逐页设计

### P1 封面
- title: 银龄守护 · 水韵江苏
- type: cover; role: hero; rhythm: peak
- layout: 主标 + 英文长标 + 副标 + 汇报信息
- visual: 无（学术封面克制）
- density: 字数约 60 / 图片 0 / 留白 35%
- anti_pattern: 禁红金、禁烟花、禁人物大头照
- description: 呈现作品名称、赛道、团队与日期，建立正式答辩语境。

### P2 目录
- title: 汇报目录
- type: catalog; role: supporting; rhythm: valley
- layout: 四段编号目录
- visual: 无
- density: 字数约 80 / 图片 0 / 留白 25%
- anti_pattern: 禁圆球编号、禁英文比中文抢眼
- description: 场景与方案、技术架构、验证与工程、创新与价值。

### P3 章节 01
- title: 场景与方案
- type: section; role: transition; rhythm: transition
- layout: 大数字 01 + 标题 + 3 要点
- visual: 无
- density: 字数约 70 / 图片 0 / 留白 40%
- anti_pattern: 禁四卡预览、禁正文段落
- description: 引出长辈看不清、子女不在身边、高风险动作需要兜底三个真实问题。

### P4 场景痛点
- title: 真实场景里的三个高频焦虑
- type: content; role: supporting; rhythm: valley
- layout: 左大图 + 右三卡 + 底部结论条
- visual: L1 kiosk.png（左 45%）
- density: 字数约 260 / 图片 1 / 留白 15%
- anti_pattern: 禁三等分卡片、禁只列痛点不给结论
- description: 用陪伴屏截图说明入口，拆解看不清/记不住/怕被骗/找不到家，并给出产品判断。

### P5 方案闭环
- title: 四个闭环，把 AI 变成办事员
- type: content; role: supporting; rhythm: valley
- layout: 四段流程链 + 底部锚点
- visual: 流程节点（SVG 语义）
- density: 字数约 280 / 图片 0 / 留白 15%
- anti_pattern: 禁无连接散卡、禁流程图无输出
- description: 日常照护、风险拦截、记忆留存、主动守护四条闭环，每条标明起点、AI 动作和落点。

### P6 章节 02
- title: 技术架构
- type: section; role: transition; rhythm: transition
- layout: 大数字 02 + 标题 + 3 要点
- visual: 无
- density: 字数约 70 / 图片 0 / 留白 40%
- anti_pattern: 禁技术栈堆砌、禁多色拼接
- description: 引出统一 Agent Runtime、规则+模型双保险、双轨数据层。

### P7 系统架构
- title: 两端入口，统一 API 与 Agent Runtime
- type: content; role: supporting; rhythm: valley
- layout: 大图配文
- visual: L1 architecture.png（占 60%）
- density: 字数约 220 / 图片 1 / 留白 15%
- anti_pattern: 禁架构图缩小到角标、禁无文字解释
- description: 展示真实架构图并解释前端、API、AI、数据、部署五层职责。

### P8 Agent Runtime
- title: 每次回答都留下可回看的决策轨迹
- type: content; role: supporting; rhythm: valley
- layout: 流程链 + 三卡说明
- visual: 流程节点
- density: 字数约 280 / 图片 0 / 留白 12%
- anti_pattern: 禁只讲工具数量、禁无高风险确认门
- description: 计划→只读工具→结构化决策→轨迹落库；13 个工具与三类 Agent 角色；高风险写工具需确认。

### P9 RAG 与引用
- title: BM25 + 向量 + 重排，命中案例可追溯
- type: content; role: hero; rhythm: peak
- layout: 左侧检索流程 + 右侧引用卡
- visual: safety.png + 引用流程
- density: 字数约 260 / 图片 1 / 留白 18%
- anti_pattern: 禁只写“用了 RAG”、禁无来源回显
- description: 24 条反诈知识库、口语别名、BM25 召回、向量融合、二阶段重排和引用回显。

### P10 多模态与适老化
- title: 视觉、语音、大字模式落到同一体验
- type: content; role: supporting; rhythm: valley
- layout: 双图 + 三卡
- visual: kiosk.png + chat.png
- density: 字数约 280 / 图片 2 / 留白 12%
- anti_pattern: 禁把适老化写成一句口号、禁图片无图注
- description: 识药/反诈图视觉入口、语音先回填确认、全局三档大字模式与无障碍细节。

### P11 章节 03
- title: 验证与工程
- type: section; role: transition; rhythm: transition
- layout: 大数字 03 + 标题 + 3 要点
- visual: 无
- density: 字数约 70 / 图片 0 / 留白 40%
- anti_pattern: 禁数据堆砌、禁无页码
- description: 引出评测基线、自动化测试、部署与可复现验证。

### P12 评测结果
- title: 15 个固定用例全部通过
- type: content; role: hero; rhythm: peak
- layout: KPI 三联数 + 评测表 + 判断条
- visual: KPI 数字
- density: 字数约 240 / 图片 0 / 留白 15%
- anti_pattern: 禁只摆数字、禁混淆 Mock 与真实模型能力
- description: 反诈 8/8、故事 3/3、Agent 4/4；说明 Mock 只验证链路，真实模型输出以当次报告为准。

### P13 部署与可复现
- title: 一键部署，双轨数据，演示可重置
- type: content; role: supporting; rhythm: valley
- layout: 左图 + 右表 + 底部结论
- visual: family.png
- density: 字数约 260 / 图片 1 / 留白 12%
- anti_pattern: 禁无部署端口、禁忽略数据重置
- description: 展示家人照护台，说明 systemd、MySQL 8、SQLite 双轨、端口 3200、演示重置和 HTTPS 语音限制。

### P14 章节 04
- title: 创新与价值
- type: section; role: transition; rhythm: transition
- layout: 大数字 04 + 标题 + 3 要点
- visual: 无
- density: 字数约 70 / 图片 0 / 留白 40%
- anti_pattern: 禁空泛愿景、禁宏大口号
- description: 从技术创新、应用创新、社会价值三个维度收束。

### P15 结束页
- title: 让长辈少一点焦虑，让家人多一点确定
- type: ending; role: hero; rhythm: peak
- layout: 金句 + 三类创新 + 社会价值 + 感谢
- visual: story.png（小图，右下）
- density: 字数约 230 / 图片 1 / 留白 30%
- anti_pattern: 禁烟花金饰、禁只写“谢谢”
- description: 汇集统一 Agent Runtime、规则+模型双保险、多模态统一路由与全局大字模式，落到家庭照护价值。
