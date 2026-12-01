import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { readdir, readFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

const requireBoard = process.argv.includes("--require-board")
const requireWorkflow = process.argv.includes("--require-workflow")
const appData = process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming")
const pluginRoot = path.join(appData, "Code", "agent-host", "computer-use-plugin")
const timeoutMs = Number(process.env.COMPUTER_USE_TIMEOUT_MS ?? 20_000)

async function resolveServer() {
  const override = process.env.OPENCODE_COMPUTER_USE_MCP
  if (override) return { executable: override, cwd: path.dirname(override) }

  const versions = await readdir(pluginRoot, { withFileTypes: true })
    .catch(() => [])
  const candidates = versions
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ version: entry.name, cwd: path.join(pluginRoot, entry.name, "win32-x64") }))
    .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))

  for (const candidate of candidates) {
    const executable = path.join(candidate.cwd, "computer-use-mcp.exe")
    try {
      await readFile(executable)
      return { executable, cwd: candidate.cwd, version: candidate.version }
    } catch {
      // Continue to the next installed version.
    }
  }

  throw new Error(
    `Computer Use MCP executable was not found under ${pluginRoot}. ` +
    "Install/enable the VS Code Computer Use extension or set OPENCODE_COMPUTER_USE_MCP.",
  )
}

class McpClient {
  constructor(executable, cwd) {
    this.child = spawn(executable, [], { cwd, stdio: ["pipe", "pipe", "pipe"] })
    this.nextId = 1
    this.pending = new Map()
    this.buffer = ""
    this.stderr = ""
    this.closed = false

    this.child.stdout.setEncoding("utf8")
    this.child.stdout.on("data", (chunk) => this.#onData(chunk))
    this.child.stderr.setEncoding("utf8")
    this.child.stderr.on("data", (chunk) => { this.stderr += chunk })
    this.child.on("error", (error) => this.#rejectAll(error))
    this.child.on("exit", (code, signal) => {
      this.closed = true
      this.#rejectAll(new Error(
        `Computer Use MCP exited (${code ?? signal}). ${this.stderr.trim()}`,
      ))
    })
  }

  #onData(chunk) {
    this.buffer += chunk
    for (;;) {
      const newline = this.buffer.indexOf("\n")
      if (newline < 0) return
      const line = this.buffer.slice(0, newline).trim()
      this.buffer = this.buffer.slice(newline + 1)
      if (!line) continue

      let message
      try {
        message = JSON.parse(line)
      } catch {
        this.#rejectAll(new Error(`Invalid MCP JSON-RPC message: ${line.slice(0, 500)}`))
        continue
      }

      if (message.id === undefined || message.id === null) continue
      const pending = this.pending.get(message.id)
      if (!pending) continue
      this.pending.delete(message.id)
      clearTimeout(pending.timer)
      if (message.error) {
        pending.reject(new Error(message.error.message ?? JSON.stringify(message.error)))
      } else {
        pending.resolve(message.result)
      }
    }
  }

  #rejectAll(error) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.pending.clear()
  }

  request(method, params = {}) {
    if (this.closed) return Promise.reject(new Error("Computer Use MCP is not running"))
    const id = this.nextId++
    const message = { jsonrpc: "2.0", id, method, params }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`MCP request timed out: ${method} (${timeoutMs} ms)`))
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      this.child.stdin.write(`${JSON.stringify(message)}\n`, (error) => {
        if (!error) return
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error)
      })
    })
  }

  notify(method, params = {}) {
    if (this.closed) throw new Error("Computer Use MCP is not running")
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`)
  }

  async connect() {
    await this.request("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "agentdock-desktop-smoke", version: "1.0.0" },
    })
    this.notify("notifications/initialized")
  }

  async callTool(name, args = {}) {
    const result = await this.request("tools/call", { name, arguments: args })
    if (result?.isError) {
      const detail = result.content?.map((item) => item.text ?? "").join("\n")
      throw new Error(`${name} failed: ${detail || "Unknown MCP tool error"}`)
    }
    return result
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.child.kill()
    this.#rejectAll(new Error("MCP client closed"))
  }
}

function textContent(result) {
  return (result?.content ?? [])
    .filter((item) => item.type === "text")
    .map((item) => item.text)
    .join("\n")
}

function parseAppRows(text) {
  return text.split(/\r?\n/).filter(Boolean).map((line) => {
    try { return JSON.parse(line) } catch { return null }
  }).filter(Boolean)
}

const server = await resolveServer()
console.log(`Computer Use MCP: ${server.version ?? server.executable}`)

const client = new McpClient(server.executable, server.cwd)
try {
  await client.connect()
  const appsResult = await client.callTool("list_apps")
  const apps = parseAppRows(textContent(appsResult))
  const opencode = apps.find((app) => app.app === "ai.opencode.desktop" && Number.isInteger(app.window))

  assert.ok(
    opencode,
    "OpenCode Desktop window was not found. Start OpenCode Desktop and open AgentDock Board, then retry.",
  )
  console.log(`OpenCode window: ${JSON.stringify(opencode.title)} (window ${opencode.window})`)

  const stateResult = await client.callTool("get_window_state", {
    app: opencode.app,
    window: opencode.window,
    mode: "full",
    // The Board is mounted inside OpenCode's review-panel subtree, which is
    // repeated in the accessibility tree. A small child budget can truncate
    // the final workflow columns (Waiting Merge / Done) and create a false
    // negative even though they are rendered.
    max_depth: 40,
    max_children: 1000,
    request_budget_ms: timeoutMs,
  })
  const state = textContent(stateResult)
  assert.ok(state, "Computer Use returned an empty OpenCode accessibility tree")

  const title = state.match(/^# app:.*$/m)?.[0] ?? "OpenCode window state captured"
  console.log(title)
  console.log(`Accessibility tree: ${state.length.toLocaleString()} characters`)

  if (requireBoard || requireWorkflow) {
    assert.match(state, /\bBoard\b/i, "AgentDock Board is not visible in the OpenCode window")
    assert.match(state, /New task/i, "AgentDock Board toolbar was not found (New task)")
    assert.match(state, /New column/i, "AgentDock Board toolbar was not found (New column)")
    assert.match(state, /AXButton[^\n]*Action Required/i, "Action Required inbox button was not found")
    console.log("AgentDock Board smoke assertions passed.")
  } else {
    console.log("Desktop accessibility smoke check passed. Use --require-board to assert AgentDock Board visibility.")
  }
  if (requireWorkflow) {
    assert.match(state, /Waiting Merge/i, "Waiting Merge workflow column was not found")
    assert.doesNotMatch(state, /Drag Action Required column/i, "Action Required must be a blocker overlay, not a progress column")
    console.log("AgentDock workflow column smoke assertions passed.")
  }
} finally {
  client.close()
}
