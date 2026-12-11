import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const endpoint = process.env.MCP_HTTP_URL ?? "http://127.0.0.1:3300/mcp";
const client = new Client({ name: "yinling-smoke-http", version: "0.1.0" });
const transport = new StreamableHTTPClientTransport(new URL(endpoint));

try {
  await client.connect(transport);
  const listed = await client.listTools();
  const names = listed.tools.map((tool) => tool.name);
  console.log(`[smoke-http] endpoint: ${endpoint}`);
  console.log(`[smoke-http] tools: ${names.join(", ")}`);

  const result = await client.callTool({
    name: "search_anti_fraud_kb",
    arguments: { query: "警察说涉嫌洗钱，要把钱转到安全账户" }
  });
  const text = result.content?.find((item) => item.type === "text")?.text ?? "(no text)";
  if (result.isError) throw new Error(text);
  console.log(`\n[smoke-http] search_anti_fraud_kb\n${text}`);
  console.log("\n[smoke-http] streamable HTTP transport ok");
} finally {
  await client.close();
}
