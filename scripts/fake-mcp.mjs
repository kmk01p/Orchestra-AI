// 가짜 MCP 서버 (검사용): 찾기 하나, 만들기 하나, 지우기 하나. import해서 쓰거나 node scripts/fake-mcp.mjs 4599
import http from "node:http";
const obj = (props, required) => ({ type: "object", properties: Object.fromEntries(props.map((p) => [p, { type: "string" }])), required });
const TOOLS = [
  { name: "search_designs", description: "Search designs", inputSchema: obj(["query"], ["query"]), annotations: { readOnlyHint: true } },
  { name: "create_design", description: "Create a new design", inputSchema: obj(["title", "content"], ["title", "content"]), annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "delete_design", description: "Delete a design", inputSchema: obj(["id"], ["id"]), annotations: { destructiveHint: true } },
];
export async function mcpServer(port, { token } = {}) {
  const calls = [];
  const srv = http.createServer(async (req, res) => {
    let b = ""; for await (const c of req) b += c;
    if (token && req.headers.authorization !== `Bearer ${token}`) { res.statusCode = 401; return res.end(); }
    if (req.method !== "POST") { res.statusCode = 405; return res.end(); }
    const m = JSON.parse(b);
    if (m.id === undefined) { res.statusCode = 202; return res.end(); }
    let result, error;
    if (m.method === "initialize") result = { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1.0.0" } };
    else if (m.method === "tools/list") result = { tools: TOOLS };
    else if (m.method === "tools/call") {
      calls.push(m.params);
      result = { content: [{ type: "text", text: m.params.name === "create_design" ? `Created: https://design.example/d/${calls.length}` : `찾은 디자인: 초록고래 포스터 (${m.params.arguments.query ?? ""})` }] };
    } else error = { code: -32601, message: "Method not found" };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...(error ? { error } : { result }) }));
  });
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  srv.calls = calls;
  return srv;
}
if (import.meta.url === `file://${process.argv[1]}`) { await mcpServer(Number(process.argv[2]) || 4599); console.log("fake mcp"); }
