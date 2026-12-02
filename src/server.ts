import { Plugin } from "@opencode/plugin"
import { BoardBridge } from "./rpc.ts"
import { bridgeQueue } from "./bridge-queue.ts"
import { toolSchemas } from "./board-tools.ts"
import { sessionOrigin } from "./session-model.ts"
import { toolSettings } from "./tool-settings.ts"
import { fetchGitHubPR } from "./github-api.ts"
import { toBoardRequestEvent } from "./request-events.ts"
import { createServer } from "node:http"
import { randomBytes } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"

// Location instances in the same server share a broker, not per-project boards.
const key = Symbol.for("opencode-board.bridge.v2")
const shared = globalThis as typeof globalThis & { [key]?: ReturnType<typeof bridgeQueue> }
const queue = shared[key] ??= bridgeQueue()
const settingsKey = Symbol.for("opencode-board.tool-settings.v1")
const preferences = globalThis as typeof globalThis & { [settingsKey]?: ReturnType<typeof toolSettings> }
const settings = preferences[settingsKey] ??= toolSettings()

// Local Control API is an authenticated transport for the standalone MCP server.
// It still sends every operation through the same Desktop-owned board store.
const controlKey = Symbol.for("opencode-board.control-api.v1")
const control = globalThis as typeof globalThis & { [controlKey]?: Promise<void> }

async function startControlApi() {
  if (control[controlKey]) return control[controlKey]
  control[controlKey] = (async () => {
    const directory = join(process.env.APPDATA || join(homedir(), ".config"), "AgentDock")
    await mkdir(directory, { recursive: true })
    const tokenPath = join(directory, "control-token")
    let token: string
    try { token = (await readFile(tokenPath, "utf8")).trim() }
    catch {
      token = randomBytes(32).toString("hex")
      await writeFile(tokenPath, token, { encoding: "utf8", flag: "wx", mode: 0o600 }).catch(async () => { token = (await readFile(tokenPath, "utf8")).trim() })
    }
    const port = Number(process.env.AGENTDOCK_CONTROL_PORT ?? 43127)
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid AGENTDOCK_CONTROL_PORT")
    const server = createServer(async (req, res) => {
      res.setHeader("content-type", "application/json; charset=utf-8")
      res.setHeader("cache-control", "no-store")
      if (req.method === "GET" && req.url === "/health") {
        res.writeHead(200).end(JSON.stringify({ service: "agentdock-control", authenticated: false }))
        return
      }
      if (req.headers.authorization !== `Bearer ${token}`) {
        res.writeHead(401).end(JSON.stringify({ error: "Unauthorized" }))
        return
      }
      if (req.method !== "POST" || req.url !== "/v1/board") {
        res.writeHead(404).end(JSON.stringify({ error: "Not found" }))
        return
      }
      try {
        let body = ""
        for await (const chunk of req) {
          body += chunk
          if (body.length > 64 * 1024) throw new Error("Request body too large")
        }
        const payload = JSON.parse(body) as { operation?: string; input?: Record<string, unknown> }
        const operation = payload.operation
        if (!operation || !Object.hasOwn(toolSchemas, operation)) throw new Error("Unsupported operation")
        if (operation === "request_event") throw new Error("Host request events are internal and cannot be invoked through the Control API")
        if (!["list", "get"].includes(operation) && process.env.AGENTDOCK_CONTROL_ALLOW_WRITES !== "true") {
          res.writeHead(403).end(JSON.stringify({ error: "Writes are disabled. Set AGENTDOCK_CONTROL_ALLOW_WRITES=true to enable mutations." }))
          return
        }
        if (operation === "remove" && process.env.AGENTDOCK_CONTROL_ALLOW_DELETE !== "true") {
          res.writeHead(403).end(JSON.stringify({ error: "Task deletion is disabled. Set AGENTDOCK_CONTROL_ALLOW_DELETE=true to enable it." }))
          return
        }
        if (!settings.enabled) throw new Error("AgentDock tools are disabled in OpenCode Desktop Settings")
        const input = payload.input ?? {}
        const timeout = operation === "wait" ? Number(input.timeout_seconds ?? 120) : 15
        if (operation === "wait" && (!Number.isInteger(timeout) || timeout < 1 || timeout > 3600)) throw new Error("timeout_seconds must be an integer between 1 and 3600")
        const result = await queue.request(
          { operation, input, sessionID: "agentdock-control-mcp" },
          new AbortController().signal,
          operation === "wait" ? { concurrent: true, timeout: timeout * 1000 + 15_000 } : {},
        )
        res.writeHead(200).end(JSON.stringify({ result }))
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        res.writeHead(400).end(JSON.stringify({ error: message }))
      }
    })
    server.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE") console.warn(`AgentDock Control API port ${port} is already in use; retaining the existing listener`)
      else console.error("AgentDock Control API failed", error)
    })
    server.listen(port, "127.0.0.1", () => console.log(`AgentDock Control API listening on 127.0.0.1:${port}`))
  })()
  return control[controlKey]
}

export default Plugin.define({
  id: "opencode-board",
  async setup(ctx) {
    await settings.load(ctx.storage)
    await startControlApi()
    await ctx.rpc.register(BoardBridge, {
      poll: async (input) => {
        const { clientID, toolsEnabled } = input as { clientID: string; toolsEnabled?: boolean }
        if (toolsEnabled !== undefined) await settings.set(toolsEnabled, ctx.storage)
        return queue.poll(clientID)
      },
      complete: async (input) => {
        const { clientID, id, result, error } = input as { clientID: string; id: string; result?: unknown; error?: string }
        queue.complete(clientID, id, result, error)
        return null
      },
      github: async (input) => {
        const value = input as { owner: string; repo: string; number: number }
        return fetchGitHubPR(value.owner, value.repo, value.number)
      },
    })
    let eventsActive = true
    let eventIterator: AsyncIterator<any> | undefined
    const forwardEvents = async () => {
      const iterator = ctx.event.subscribe({ types: ["permission.asked", "permission.replied", "form.created", "form.replied", "form.cancelled"] })[Symbol.asyncIterator]()
      eventIterator = iterator
      while (eventsActive) {
        const next = await iterator.next()
        if (next.done || !eventsActive) break
        const event = next.value as any
        const request = toBoardRequestEvent(event)
        if (!request) continue
        try { await queue.request(request, new AbortController().signal, { timeout: 5_000 }) }
        catch (error) { console.warn("AgentDock could not synchronize a human request event", { type: event.type, error: String(error) }) }
      }
    }
    void forwardEvents().catch((error) => console.warn("AgentDock host event subscription stopped", error))
    await ctx.tool.transform((editor) => {
      if (!settings.enabled) return
      for (const [operation, definition] of Object.entries(toolSchemas)) {
        if (operation === "request_event") continue
        editor.add({
          name: `board_${operation}`,
          description: `${definition.description} Requires OpenCode Desktop open and connected.`,
          input: { type: "object", properties: definition.properties, required: [...definition.required], additionalProperties: false },
          execute: async (input, context) => {
            if (!settings.enabled) throw new Error("Board agent tools are disabled in Settings.")
            if (operation !== "list" && operation !== "get" && operation !== "wait") {
              await ctx.permission.assert({ sessionID: context.sessionID, agent: context.agent, source: { type: "tool", messageID: context.messageID, id: context.id }, action: operation === "start_session" ? "board_start_session" : operation === "remove" ? "board_remove" : "board_update", resources: [String((input as Record<string, unknown>).task_id ?? "new")], save: ["*"] })
            }
            const origin = operation === "start_session" ? await sessionOrigin(ctx.session, context.sessionID) : undefined
            const timeout = (input as Record<string, unknown>).timeout_seconds ?? 120
            if (operation === "wait" && (typeof timeout !== "number" || !Number.isInteger(timeout) || timeout < 1 || timeout > 3600)) throw new Error("timeout_seconds must be an integer between 1 and 3600")
            if (!settings.enabled) throw new Error("Board agent tools are disabled in Settings.")
            const result = await queue.request({ operation, input, sessionID: context.sessionID, ...(origin ?? {}) }, context.signal, operation === "wait" ? { concurrent: true, timeout: Number(timeout) * 1000 + 15_000 } : {})
            return { content: JSON.stringify(result) }
          },
        })
      }
    })
    const unsubscribeSettings = settings.subscribe(() => ctx.tool.reload())
    return () => { eventsActive = false; void eventIterator?.return?.(); unsubscribeSettings() }
  },
})
