import assert from "node:assert/strict"
import { createServer } from "node:http"
import { once } from "node:events"
import { after, before, test } from "node:test"
import { fileURLToPath } from "node:url"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"

const token = "test-agentdock-control-token"
let httpServer
let baseUrl

before(async () => {
  httpServer = createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${token}`) {
      res.writeHead(401).end(JSON.stringify({ error: "Unauthorized" }))
      return
    }
    let body = ""
    for await (const chunk of req) body += chunk
    const { operation, input } = JSON.parse(body)
    res.writeHead(200, { "content-type": "application/json" })
    res.end(JSON.stringify({ result: { operation, input, tasks: [{ id: "task-1", title: "Fixture task" }] } }))
  })
  httpServer.listen(0, "127.0.0.1")
  await once(httpServer, "listening")
  baseUrl = `http://127.0.0.1:${httpServer.address().port}`
})

after(async () => {
  if (httpServer?.listening) await new Promise((resolve) => httpServer.close(resolve))
})

test("AgentDock MCP exposes tools and forwards calls through the authenticated Control API", async () => {
  const script = fileURLToPath(new URL("../scripts/agentdock-mcp.mjs", import.meta.url))
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [script],
    env: { ...process.env, AGENTDOCK_CONTROL_URL: baseUrl, AGENTDOCK_CONTROL_TOKEN: token },
  })
  const client = new Client({ name: "agentdock-mcp-test", version: "1.0.0" })
  try {
    await client.connect(transport)
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map((tool) => tool.name), [
      "agentdock_list_tasks", "agentdock_get_task", "agentdock_create_task", "agentdock_update_task",
      "agentdock_move_task", "agentdock_link_session", "agentdock_start_task", "agentdock_request_add", "agentdock_request_resolve",
      "agentdock_link_pr", "agentdock_unlink_pr", "agentdock_reopen_task", "agentdock_wait_task", "agentdock_remove_task",
    ])
    const result = await client.callTool({ name: "agentdock_list_tasks", arguments: { query: "fixture" } })
    assert.equal(result.isError, undefined)
    assert.match(result.content[0].text, /Fixture task/)
    assert.match(result.content[0].text, /fixture/)
    const started = await client.callTool({ name: "agentdock_start_task", arguments: { task_id: "task-1", open: false } })
    assert.equal(started.isError, undefined)
    assert.match(started.content[0].text, /"operation": "start_session"/)
    assert.match(started.content[0].text, /"task_id": "task-1"/)
  } finally {
    await client.close().catch(() => {})
  }
})
