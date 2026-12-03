import { defineConfig, type Plugin } from "vite"
import solid from "vite-plugin-solid"
import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"

function agentDockApi(): Plugin {
  return {
    name: "agentdock-local-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next()
        if (!req.url.startsWith("/api/session/events?") ) {
          res.setHeader("content-type", "application/json; charset=utf-8")
          res.setHeader("cache-control", "no-store")
        }
        try {
          const directory = join(process.env.APPDATA || join(homedir(), ".config"), "AgentDock")
          const token = (await readFile(join(directory, "control-token"), "utf8")).trim()
          if (req.method === "GET" && req.url.startsWith("/api/session/events?")) {
            const upstream = await fetch(`http://127.0.0.1:43127${req.url.replace("/api/session/events", "/v1/session/events")}`, { headers: { authorization: `Bearer ${token}`, accept: "text/event-stream" }, signal: AbortSignal.timeout(24 * 60 * 60 * 1000) })
            res.statusCode = upstream.status
            upstream.headers.forEach((value, key) => res.setHeader(key, value))
            if (!upstream.body) { res.end(); return }
            const reader = upstream.body.getReader()
            res.on("close", () => { void reader.cancel() })
            try {
              while (true) {
                const { done, value } = await reader.read()
                if (done) break
                if (!res.write(Buffer.from(value))) await new Promise<void>((resolve) => res.once("drain", resolve))
              }
            } finally { res.end() }
            return
          }
          if (req.url === "/api/health" && req.method === "GET") {
            const response = await fetch("http://127.0.0.1:43127/health")
            res.statusCode = response.ok ? 200 : 503
            res.end(JSON.stringify(await response.json()))
            return
          }
          if (!["/api/board", "/api/task/start", "/api/session", "/api/session/models", "/api/session/prompt", "/api/session/permissions", "/api/session/permission/reply"].includes(req.url) || req.method !== "POST") {
            res.statusCode = 404
            res.end(JSON.stringify({ error: "Not found" }))
            return
          }
          let body = ""
          for await (const chunk of req) {
            body += chunk
            if (body.length > 256 * 1024) throw new Error("Request body too large")
          }
          const endpoint = req.url === "/api/task/start" ? "/v1/task/start" : req.url === "/api/session" ? "/v1/session" : req.url === "/api/session/models" ? "/v1/session/models" : req.url === "/api/session/prompt" ? "/v1/session/prompt" : req.url === "/api/session/permissions" ? "/v1/session/permissions" : req.url === "/api/session/permission/reply" ? "/v1/session/permission/reply" : "/v1/board"
          const response = await fetch(`http://127.0.0.1:43127${endpoint}`, {
            method: "POST",
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body,
          })
          res.statusCode = response.status
          res.end(await response.text())
        } catch (error) {
          if (res.destroyed || res.writableEnded) return
          res.statusCode = 503
          res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
        }
      })
    },
  }
}

export default defineConfig({
  root: "web",
  plugins: [solid(), agentDockApi()],
  server: { host: "127.0.0.1", port: 4173, strictPort: true },
  build: { outDir: "../dist-web", emptyOutDir: true },
})
