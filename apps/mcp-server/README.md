# 银龄守护 MCP Server

把「银龄守护」的能力以 [Model Context Protocol](https://modelcontextprotocol.io) 工具的形式开放给外部 AI 助手（Claude Desktop、Qoder 等），演示 Agent 生态接入。

## 工具

| 工具 | 类型 | 说明 |
| --- | --- | --- |
| `get_weather` | 只读 | 查询城市今日天气与温度范围 |
| `get_medications` | 只读 | 读取用药计划、服药时间与今日完成情况 |
| `search_anti_fraud_kb` | 只读 | 在国家反诈中心知识库中检索相似骗局 |
| `check_scam` | 只读 | 对短信/聊天/链接做风险鉴定 |
| `get_location` | 只读 | 读取长辈最近一次定位（防走失） |
| `set_geofence` | 写入 | 创建圆形电子围栏，离开时通知家人 |

`set_geofence` 为写入操作，客户端调用前应先向用户确认。所有结果仅供参考，不替代医生诊断或警方判断。

## 运行

```bash
# 1. 启动后端（演示模式，无需真实模型密钥）
DEMO_MODE=1 LLM_MOCK=1 npm run dev -w apps/api

# 2a. 启动 MCP Server（stdio，本地工具接入）
npm run dev -w apps/mcp-server

# 2b. 或启动 MCP Server（Streamable HTTP，支持 SSE 流式响应）
npm run dev:http -w apps/mcp-server
# 默认端点：http://127.0.0.1:3300/mcp；健康检查：http://127.0.0.1:3300/healthz
```

HTTP 模式是无状态接入，适合 Web 端与外部助手调用；stdio 模式保留给 Claude Desktop 等本地客户端。默认通过 `POST /api/auth/demo-login` 以演示账号登录（要求后端 `DEMO_MODE=1`），并复用返回的会话 Cookie。

生产环境（`DEMO_MODE=0`）不能使用演示登录，请注入一个已登录的真实会话 Cookie：

```bash
# 方式一：直接传 Cookie（注意不要写进仓库或命令行历史）
export MCP_SESSION_COOKIE="yinling_session=..."

# 方式二：从文件读取，适合 systemd / 容器密钥挂载（推荐）
export MCP_SESSION_COOKIE_FILE=/etc/yinling/mcp_cookie.txt
```

设置任一变量后不再自动演示登录；Cookie 过期时会明确报错并提示更新，而不是静默退回演示账号。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `API_BASE_URL` | `http://127.0.0.1:3100` | 银龄守护后端地址 |
| `MCP_DEMO_ROLE` | `elder` | 演示登录角色：`elder` / `family` / `institution` / `admin` |
| `MCP_SESSION_COOKIE` | 空 | 已有会话 Cookie；设置后不再自动演示登录 |
| `MCP_SESSION_COOKIE_FILE` | 空 | 从文件读取会话 Cookie（优先于内联值）；适合生产密钥管理 |
| `MCP_TIMEOUT_MS` | `15000` | 单次接口超时 |
| `MCP_TRANSPORT` | `stdio` | `stdio` 或 `http`；命令行传 `--http` 等同 |
| `MCP_HOST` | `127.0.0.1` | HTTP 模式监听地址；公网接入可设 `0.0.0.0` |
| `MCP_PORT` | `3300` | HTTP 模式监听端口 |

## 客户端配置示例

```json
{
  "mcpServers": {
    "yinling-shouhu": {
      "command": "npx",
      "args": ["tsx", "D:/传智杯AI web/work/apps/mcp-server/src/index.ts"],
      "env": {
        "API_BASE_URL": "http://127.0.0.1:3100",
        "MCP_DEMO_ROLE": "elder"
      }
    }
  }
}
```

生产接入示例（后端已关闭演示模式）：

```json
{
  "mcpServers": {
    "yinling-shouhu": {
      "command": "npx",
      "args": ["tsx", "D:/传智杯AI web/work/apps/mcp-server/src/index.ts"],
      "env": {
        "API_BASE_URL": "https://your-domain.example",
        "MCP_SESSION_COOKIE_FILE": "/etc/yinling/mcp_cookie.txt"
      }
    }
  }
}
```

Streamable HTTP 客户端示例：

```json
{
  "mcpServers": {
    "yinling-shouhu-http": {
      "type": "streamable-http",
      "url": "http://127.0.0.1:3300/mcp"
    }
  }
}
```

## 冒烟测试

需先启动后端：

```bash
npm run smoke -w apps/mcp-server
```

stdio 脚本会依次调用只读工具并打印结果，不会创建电子围栏。HTTP 模式先启动 `npm run dev:http -w apps/mcp-server`，再执行：

```bash
npm run smoke:http -w apps/mcp-server
```
