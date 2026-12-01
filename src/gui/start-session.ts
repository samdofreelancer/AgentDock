import type { Context, MountedSession } from "@opencode/plugin/gui"
import { taskPrompt, taskLinks, moveCard, type Task } from "./kanban-model"
import type { BoardStore } from "./kanban-storage"
import { sessionOrigin, type SessionModel } from "../session-model.ts"

export async function openBoardBesideSession(ctx: Context, serverID: string, sessionID: string) {
  // `tabs.open` is asynchronous from the plugin's point of view: the shell
  // publishes the new SessionRef only after its tab has been created. Looking
  // it up in the same tick silently skipped opening the Board for new tabs.
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    const session = ctx.sessions.list().find((item) => item.id === sessionID && item.server.id === serverID)
    if (session?.location) {
      ctx.layout.open(`${ctx.id}:kanban`, session, { tab: "select" })
      return true
    }
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  ctx.toast.show({
    title: "Session opened without Board",
    description: "Open the Board from the session panel menu. OpenCode did not publish the new session tab in time.",
    variant: "default",
  })
  return false
}

export function sessionLauncher(ctx: Context, board: BoardStore) {
  const creating = new Set<string>()

  return async (session: { server: string; directory: string; model: SessionModel }, task: Task, options: { open?: boolean; focus?: boolean } = {}) => {
    const serverID = task.project?.server ?? session.server
    const directory = task.project?.directory ?? session.directory
    const taskID = task.id
    const text = taskPrompt(task)
    const key = JSON.stringify([serverID, directory, taskID])
    if (creating.has(key)) throw new Error("A session is already being started for this task.")
    creating.add(key)
    try {
      const server = ctx.servers.get(serverID)
      if (!server?.connected) throw new Error("The workspace server is disconnected.")
      // The returned id is authoritative; no draft-tab discovery or prompt matching.
      const created = server.data.session.create({ title: task.title, location: { directory }, model: session.model })
      const info = await created.request
      let linked = false
      board.update((draft) => {
        const current = draft.cards.find((item) => item.id === taskID)
        if (!current) return
        current.links = [...taskLinks(current, serverID), { id: info.id, server: serverID }]
        current.session = ""
        current.sessions = []
        current.updatedAt = Date.now()
        linked = true
      })
      if (!linked) throw new Error("The task was deleted. The new session was not started.")
      if (options.open ?? true) {
        const target = { server: serverID, id: info.id }
        ctx.tabs.open(target, { focus: options.focus ?? true })
        // A background session should not steal the current workspace. When
        // focused, wait until OpenCode publishes its SessionRef, then restore
        // the Board in that session's side panel.
        if (options.focus ?? true) await openBoardBesideSession(ctx, serverID, info.id)
      }
      const live = ctx.servers.get(serverID)
      if (!live?.connected) throw new Error("The session was linked, but the server disconnected before the task could be sent.")
      await live.data.session.prompt({ sessionID: info.id, text })
      board.update((draft) => {
        const current = draft.cards.find((item) => item.id === taskID)
        if (!current || current.status !== "open") return
        const index = draft.cards.filter((item) => item.status === "progress").length
        draft.cards = moveCard(draft.cards, taskID, "progress", index, { startedSession: true })
        const moved = draft.cards.find((item) => item.id === taskID)
        if (moved) moved.updatedAt = Date.now()
      })
      return { task_id: taskID, session_id: info.id, server: serverID, directory, model: session.model, status: board.value?.cards.find((item) => item.id === taskID)?.status }
    } finally {
      creating.delete(key)
    }
  }
}

export type SessionLauncher = ReturnType<typeof sessionLauncher>

export function sessionStarter(ctx: Context, board: BoardStore, launch = sessionLauncher(ctx, board)) {
  return async (session: MountedSession, task: Task, selectedModel?: SessionModel) => {
    try {
      const source = ctx.servers.get(session.server.id)
      if (!source?.connected) throw new Error("The launching session's server is disconnected.")
      const origin = await sessionOrigin(source.client.session, session.id)
      await launch({ server: session.server.id, ...origin, model: selectedModel ?? origin.model }, task)
    } catch (error) {
      ctx.toast.show({ title: "Could not start session", description: error instanceof Error ? error.message : String(error), variant: "error" })
    }
  }
}
