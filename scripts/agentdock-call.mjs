#!/usr/bin/env node
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { fileURLToPath } from "node:url"

const [argName, ...cliArgs] = process.argv.slice(2)
const name = process.env.AGENTDOCK_MCP_TOOL || argName
const rawArgs = process.env.AGENTDOCK_MCP_ARGS ?? (cliArgs.join(" ") || "{}")
if (!name) {
  process.stderr.write("Usage: node scripts/agentdock-call.mjs <tool_name> '<json arguments>'\n")
  process.exit(2)
}

let args
try { args = JSON.parse(rawArgs) }
catch { process.stderr.write("Arguments must be valid JSON\n"); process.exit(2) }

const transport = new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL("./agentdock-mcp.mjs", import.meta.url))] })
const client = new Client({ name: "chatgpt-agentdock-bridge", version: "1.0.0" })
try {
  await client.connect(transport)
  const result = await client.callTool({ name, arguments: args })
  for (const item of result.content ?? []) if (item.type === "text") process.stdout.write(`${item.text}\n`)
  if (result.isError) process.exitCode = 1
} finally {
  await client.close().catch(() => {})
}
