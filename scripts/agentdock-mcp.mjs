#!/usr/bin/env node
import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { z } from "zod"

const appData = process.env.APPDATA || join(homedir(), ".config")
const tokenPath = join(appData, "AgentDock", "control-token")
const baseUrl = (process.env.AGENTDOCK_CONTROL_URL || "http://127.0.0.1:43127").replace(/\/$/, "")
const token = (process.env.AGENTDOCK_CONTROL_TOKEN || await readFile(tokenPath, "utf8")).trim()

async function callBoard(operation, input = {}) {
  const response = await fetch(`${baseUrl}/v1/board`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ operation, input }),
    signal: AbortSignal.timeout(operation === "wait" ? (Number(input.timeout_seconds ?? 120) * 1000 + 25_000) : 25_000),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `AgentDock returned HTTP ${response.status}`)
  return payload.result
}

const server = new McpServer({ name: "agentdock-control", version: "1.0.0" })
const project = z.object({ server: z.string().min(1), directory: z.string().min(1), name: z.string().optional() }).nullable().optional()

function register(name, description, schema, operation, annotations = {}) {
  server.registerTool(name, { description, inputSchema: schema, annotations }, async (args) => {
    try {
      const result = await callBoard(operation, args)
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] }
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] }
    }
  })
}

register("agentdock_list_tasks", "List AgentDock columns and tasks. Supports query, column, label, and project-directory filters.", {
  query: z.string().optional(), column_id: z.string().optional(), label: z.string().optional(), project_directory: z.string().optional(),
}, "list", { readOnlyHint: true, openWorldHint: false })

register("agentdock_get_task", "Read a task's complete description, project, session links, and update timestamp.", {
  task_id: z.string().min(1),
}, "get", { readOnlyHint: true, openWorldHint: false })

register("agentdock_create_task", "Create a task in AgentDock. Does not start an agent session.", {
  title: z.string().min(1), description: z.string().optional(), labels: z.string().optional(), column_id: z.string().optional(), project,
}, "create", { destructiveHint: false, openWorldHint: false })

register("agentdock_update_task", "Update supplied task fields. Use expected_updated_at from agentdock_get_task to prevent overwriting concurrent edits.", {
  task_id: z.string().min(1), title: z.string().min(1).optional(), description: z.string().optional(), labels: z.string().optional(), project,
  expected_updated_at: z.number().optional(),
}, "update", { destructiveHint: false, openWorldHint: false })

register("agentdock_move_task", "Move a task to another column or reorder it. Position is zero-based; omit it to append.", {
  task_id: z.string().min(1), column_id: z.string().optional(), position: z.number().int().nonnegative().optional(),
}, "move", { destructiveHint: false, openWorldHint: false })

register("agentdock_link_session", "Link a session to a task or unlink it. This does not create or stop sessions.", {
  task_id: z.string().min(1), unlink: z.boolean().optional(), session_id: z.string().min(1).optional(), server: z.string().min(1).optional(),
}, "link_session", { destructiveHint: false, openWorldHint: false })

register("agentdock_start_task", "Start an OpenCode session for a task, link it, send the task instructions, and move it from Open to In progress only after the prompt is accepted. Uses the currently open OpenCode conversation's model; task project overrides its directory/server.", {
  task_id: z.string().min(1), open: z.boolean().optional(),
}, "start_session", { destructiveHint: false, openWorldHint: false })

register("agentdock_request_add", "Explicitly record a Permission or Decision request for a session linked to a task. Never infer requests from ordinary text.", {
  task_id: z.string().min(1), session_id: z.string().min(1), request_id: z.string().optional(), request_type: z.enum(["permission", "decision"]), title: z.string().min(1), context: z.string().optional(),
}, "request_add", { destructiveHint: false, openWorldHint: false })

register("agentdock_request_resolve", "Resolve one pending human request. The task returns to In progress after all linked-session requests are resolved.", {
  task_id: z.string().min(1), request_id: z.string().min(1),
}, "request_resolve", { destructiveHint: false, openWorldHint: false })

register("agentdock_link_pr", "Link one primary GitHub pull request to a task using its HTTPS URL. GitHub credentials are not stored in task data.", {
  task_id: z.string().min(1), url: z.string().url(),
}, "link_pr", { destructiveHint: false, openWorldHint: false })

register("agentdock_unlink_pr", "Remove the primary GitHub PR association while retaining task history and linked sessions.", {
  task_id: z.string().min(1),
}, "unlink_pr", { destructiveHint: false, openWorldHint: false })

register("agentdock_reopen_task", "Reopen a Done task into Open while retaining description, session links and GitHub PR.", {
  task_id: z.string().min(1),
}, "reopen", { destructiveHint: false, openWorldHint: false })

register("agentdock_wait_task", "Wait for linked task sessions to finish their current work and return their latest outcomes. Can target one linked session; does not move the task.", {
  task_id: z.string().min(1), session_id: z.string().min(1).optional(), server: z.string().min(1).optional(),
  timeout_seconds: z.number().int().min(1).max(3600).optional(),
}, "wait", { readOnlyHint: true, openWorldHint: false })

register("agentdock_remove_task", "Permanently remove a task and its board links. Linked OpenCode sessions are not stopped or deleted.", {
  task_id: z.string().min(1),
}, "remove", { destructiveHint: true, openWorldHint: false })

const transport = new StdioServerTransport()
await server.connect(transport)
