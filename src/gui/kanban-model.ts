import { Schema } from "effect"

export const columns = [
  { id: "open", title: "Open", color: "var(--v2-state-fg-info)" },
  { id: "progress", title: "In progress", color: "var(--v2-state-fg-warning)" },
  { id: "review", title: "Review", color: "var(--v2-text-text-accent)" },
  { id: "waiting-merge", title: "Waiting Merge", color: "var(--v2-state-fg-warning)" },
  { id: "done", title: "Done", color: "var(--v2-state-fg-success)" },
] as const

export const TaskProjectSchema = Schema.Struct({ server: Schema.String, directory: Schema.String, name: Schema.optional(Schema.String) })
export type TaskProject = typeof TaskProjectSchema.Type
export const SessionLinkSchema = Schema.Struct({ server: Schema.String, id: Schema.String })
export type SessionLink = typeof SessionLinkSchema.Type
export const TaskRequestSchema = Schema.Struct({
  id: Schema.String, sessionID: Schema.String, type: Schema.Literals(["permission", "decision"]),
  title: Schema.String, context: Schema.String, createdAt: Schema.Number, resolvedAt: Schema.optional(Schema.Number),
  source: Schema.optional(Schema.Literals(["host", "manual"])),
})
export type TaskRequest = typeof TaskRequestSchema.Type
export const GitHubPRSchema = Schema.Struct({ url: Schema.String, owner: Schema.String, repo: Schema.String, number: Schema.Number })
export type GitHubPR = typeof GitHubPRSchema.Type
export const GitHubReviewSchema = Schema.Struct({ reviewer: Schema.String, state: Schema.String, submittedAt: Schema.String })
export type GitHubReview = typeof GitHubReviewSchema.Type
export const GitHubSnapshotSchema = Schema.Struct({
  state: Schema.Literals(["open", "closed"]), draft: Schema.Boolean, merged: Schema.Boolean,
  title: Schema.String, htmlUrl: Schema.String, updatedAt: Schema.String,
  reviews: Schema.Array(GitHubReviewSchema), fingerprint: Schema.String,
})
export type GitHubSnapshot = typeof GitHubSnapshotSchema.Type
export const GitHubSyncSchema = Schema.Struct({
  snapshot: Schema.optional(GitHubSnapshotSchema), lastSyncedAt: Schema.optional(Schema.Number),
  lastError: Schema.optional(Schema.String), manualOverrideFingerprint: Schema.optional(Schema.String),
})
export type GitHubSync = typeof GitHubSyncSchema.Type

export const CardSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  description: Schema.String,
  labels: Schema.String,
  status: Schema.String,
  session: Schema.String,
  sessions: Schema.optional(Schema.Array(Schema.String)),
  links: Schema.optional(Schema.Array(SessionLinkSchema)),
  project: Schema.optional(TaskProjectSchema),
  requests: Schema.optional(Schema.Array(TaskRequestSchema)),
  githubPR: Schema.optional(GitHubPRSchema),
  githubSync: Schema.optional(GitHubSyncSchema),
  updatedAt: Schema.optional(Schema.Number),
})
export const ColumnSchema = Schema.Struct({ id: Schema.String, title: Schema.String, color: Schema.String })
export type Column = typeof ColumnSchema.Type
export const BoardSchema = Schema.Struct({ name: Schema.optional(Schema.String), cards: Schema.Array(CardSchema), columns: Schema.Array(ColumnSchema) })
export type Task = typeof CardSchema.Type
export type Status = Task["status"]
export function taskSessions(task: Pick<Task, "session" | "sessions">): string[] {
  return [...new Set([task.session, ...(task.sessions ?? [])].filter(Boolean))]
}

export function taskLinks(task: Pick<Task, "session" | "sessions" | "links" | "project">, fallbackServer: string): SessionLink[] {
  const links = [...(task.links ?? []), ...taskSessions(task).map((id) => ({ id, server: task.project?.server ?? fallbackServer }))]
  return links.filter((link, index) => links.findIndex((item) => item.id === link.id && item.server === link.server) === index)
}

export function projectKey(project: TaskProject): string {
  return JSON.stringify([project.server, project.directory])
}

export function projectTitle(project: TaskProject): string {
  return project.name?.trim() || project.directory.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || project.directory
}

export function taskIsRunning(task: Pick<Task, "session" | "sessions" | "links" | "project">, status: (id: string, server: string) => "idle" | "running" | undefined, connected: boolean, fallbackServer = ""): boolean {
  return connected && taskLinks(task, fallbackServer).some((link) => status(link.id, link.server) === "running")
}
export function initialBoard(): typeof BoardSchema.Type {
  return { name: "Board", cards: [], columns: columns.map((column) => ({ ...column })) }
}

/** Remove the legacy blocker column, migrate its tasks, and add missing progress columns. */
export function ensureWorkflowColumns(board: typeof BoardSchema.Type): typeof BoardSchema.Type {
  const next = board.columns.filter((column) => column.id !== "action-required")
  const migratedCards = board.cards.map((card) => card.status === "action-required" ? { ...card, status: "progress" } : card)
  const missing = columns.filter((column) => !next.some((item) => item.id === column.id))
  if (!missing.length && next.length === board.columns.length && migratedCards.every((card, index) => card === board.cards[index])) return board
  for (const column of missing) {
    const preferred = columns.findIndex((item) => item.id === column.id)
    const nextBuiltin = columns.slice(preferred + 1).find((item) => next.some((existing) => existing.id === item.id))
    const index = nextBuiltin ? next.findIndex((item) => item.id === nextBuiltin.id) : next.length
    next.splice(index, 0, { ...column })
  }
  return { ...board, columns: next, cards: migratedCards }
}

export function pendingRequests(task: Pick<Task, "requests">): TaskRequest[] {
  return (task.requests ?? []).filter((request) => !request.resolvedAt)
}

export type PendingRequestInboxSession = { sessionID: string; requests: TaskRequest[] }
export type PendingRequestInboxGroup = { task: Task; sessions: PendingRequestInboxSession[] }

/** Group actionable requests by task while retaining each task's request order. */
export function pendingRequestInbox(cards: readonly Task[]): PendingRequestInboxGroup[] {
  return cards.flatMap((task) => {
    const sessions = new Map<string, TaskRequest[]>()
    for (const request of pendingRequests(task)) sessions.set(request.sessionID, [...(sessions.get(request.sessionID) ?? []), request])
    const grouped = [...sessions].map(([sessionID, requests]) => ({
      sessionID,
      requests: requests.sort((a, b) => b.createdAt - a.createdAt),
    })).sort((a, b) => b.requests[0].createdAt - a.requests[0].createdAt)
    return grouped.length ? [{ task, sessions: grouped }] : []
  })
}

export function addTaskRequest<T extends Task>(cards: readonly T[], taskID: string, request: TaskRequest): T[] {
  return cards.map((task) => {
    if (task.id !== taskID) return task
    const requests = task.requests ?? []
    if (requests.some((item) => item.id === request.id)) return task
    return { ...task, requests: [...requests, { ...request, source: request.source ?? "manual" }] }
  })
}

export function resolveTaskRequest<T extends Task>(cards: readonly T[], taskID: string, requestID: string, at = Date.now()): T[] {
  return cards.map((task) => {
    if (task.id !== taskID || !(task.requests ?? []).some((item) => item.id === requestID && !item.resolvedAt)) return task
    const requests = task.requests!.map((item) => item.id === requestID ? { ...item, resolvedAt: at } : item)
    return { ...task, requests }
  })
}

export function latestReviews(reviews: readonly GitHubReview[]): GitHubReview[] {
  const latest = new Map<string, GitHubReview>()
  for (const review of reviews) {
    const previous = latest.get(review.reviewer.toLowerCase())
    if (!previous || Date.parse(review.submittedAt) >= Date.parse(previous.submittedAt)) latest.set(review.reviewer.toLowerCase(), review)
  }
  return [...latest.values()]
}

/** Apply a newly observed PR snapshot only once; unchanged polls never override manual moves. */
export function applyGitHubSnapshot<T extends Task>(task: T, snapshot: GitHubSnapshot, syncedAt = Date.now()): T {
  const previous = task.githubSync
  if (previous?.snapshot?.fingerprint === snapshot.fingerprint) {
    return { ...task, githubSync: { ...previous, snapshot, lastSyncedAt: syncedAt, lastError: undefined } }
  }
  let status = task.status
  const overridden = snapshot.fingerprint === previous?.manualOverrideFingerprint
  if (!overridden && task.githubPR) {
    if (snapshot.merged) status = "done"
    else if (snapshot.state === "open" && !snapshot.draft) {
      const reviews = latestReviews(snapshot.reviews)
      if (reviews.some((review) => review.state === "CHANGES_REQUESTED")) {
        if (status === "review" || status === "waiting-merge") status = "progress"
      } else if (reviews.some((review) => review.state === "APPROVED")) {
        if (status === "review") status = "waiting-merge"
      } else if (status === "progress") status = "review"
    }
  }
  return { ...task, status, githubSync: { ...previous, snapshot, lastSyncedAt: syncedAt, lastError: undefined, manualOverrideFingerprint: undefined } }
}

export type GitHubRefreshResult = { snapshot: GitHubSnapshot } | { error: string }

export async function refreshTaskPR(task: Pick<Task, "githubPR">, fetchSnapshot: (pr: GitHubPR) => Promise<GitHubSnapshot>): Promise<GitHubRefreshResult | undefined> {
  if (!task.githubPR) return
  try { return { snapshot: await fetchSnapshot(task.githubPR) } }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { error: message }
  }
}

export function applyGitHubRefresh<T extends Task>(task: T, result: GitHubRefreshResult, syncedAt = Date.now()): T {
  if ("snapshot" in result) return applyGitHubSnapshot(task, result.snapshot, syncedAt)
  return { ...task, githubSync: { ...task.githubSync, lastError: result.error } }
}

export function markManualTransition<T extends Task>(task: T, status: string): T {
  return { ...task, status, githubSync: task.githubSync?.snapshot
    ? { ...task.githubSync, manualOverrideFingerprint: task.githubSync.snapshot.fingerprint }
    : task.githubSync }
}

export function reopenTask<T extends Task>(task: T): T {
  if (task.status !== "done") return task
  return markManualTransition(task, "open")
}

export function applyRequestEvent<T extends Task>(cards: readonly T[], event: { action: "asked" | "resolved"; requestID: string; sessionID: string; type?: "permission" | "decision"; title?: string; context?: string; createdAt?: number }): T[] {
  return cards.map((task) => {
    if (!taskLinks(task, "").some((link) => link.id === event.sessionID)) return task
    if (event.action === "resolved") return resolveTaskRequest([task], task.id, event.requestID)[0] ?? task
    if (!event.type) return task
    return addTaskRequest([task], task.id, { id: event.requestID, sessionID: event.sessionID, type: event.type, title: event.title ?? event.type, context: event.context ?? "", createdAt: event.createdAt ?? Date.now(), source: "host" })[0] ?? task
  })
}

export function parseGitHubPRUrl(value: string): GitHubPR {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error("Enter a valid GitHub pull request URL") }
  const match = url.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)\/?$/)
  if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "github.com" || !match || url.username || url.password) {
    throw new Error("PR URL must use https://github.com/{owner}/{repo}/pull/{number}")
  }
  const number = Number(match[3])
  if (!Number.isSafeInteger(number) || number < 1) throw new Error("Invalid GitHub pull request number")
  return { url: `https://github.com/${match[1]}/${match[2]}/pull/${number}`, owner: match[1], repo: match[2], number }
}

/** Merge the two legacy intake columns without losing tasks or their relative order. */
export function normalizeOpenColumn(board: typeof BoardSchema.Type): typeof BoardSchema.Type {
  const legacyIndexes = board.columns.flatMap((column, index) => ["backlog", "ready"].includes(column.id) ? [index] : [])
  const hasLegacyTasks = board.cards.some((card) => card.status === "backlog" || card.status === "ready")
  const open = board.columns.find((column) => column.id === "open")
  if (!legacyIndexes.length && !hasLegacyTasks && open) return ensureWorkflowColumns(board)

  const nextColumns = board.columns.filter((column) => column.id !== "backlog" && column.id !== "ready")
  if (!open) {
    const index = legacyIndexes.length ? Math.min(...legacyIndexes) : 0
    nextColumns.splice(Math.min(index, nextColumns.length), 0, { id: "open", title: "Open", color: "var(--v2-state-fg-info)" })
  }
  return ensureWorkflowColumns({
    columns: nextColumns,
    cards: board.cards.map((card) => card.status === "backlog" || card.status === "ready" ? { ...card, status: "open" } : card),
  })
}

export function placeColumn(items: readonly Column[], id: string, index: number): Column[] {
  const source = items.find((item) => item.id === id)
  if (!source) return [...items]
  const next = items.filter((item) => item.id !== id)
  next.splice(Math.max(0, Math.min(next.length, index)), 0, source)
  return next
}

export function deleteColumn(board: typeof BoardSchema.Type, id: string, destination?: string): typeof BoardSchema.Type {
  if (!board.columns.some((column) => column.id === id) || board.columns.length <= 1) return board
  const hasTasks = board.cards.some((card) => card.status === id)
  if (hasTasks && (!destination || destination === id || !board.columns.some((column) => column.id === destination))) return board
  if (id === "open" && destination === "progress" && hasTasks) return board
  return { columns: board.columns.filter((column) => column.id !== id), cards: board.cards.map((card) => card.status === id ? { ...card, status: destination! } : card) }
}
export const BoardViewSchema = Schema.Struct({
  collapsed: Schema.Array(Schema.String),
  mode: Schema.Literals(["overlay", "split", "full"]),
  splitWidth: Schema.optional(Schema.Number),
  overlayWidth: Schema.optional(Schema.Number),
})
export type DetailMode = typeof BoardViewSchema.Type.mode

export function detailWidthBounds(available: number, mode: DetailMode): { min: number; max: number } {
  const max = Math.max(0, available - (mode === "split" ? 232 : mode === "overlay" ? 24 : 0))
  return { min: Math.min(280, max), max }
}

export function clampDetailWidth(width: number, available: number, mode: DetailMode): number {
  const { min, max } = detailWidthBounds(available, mode)
  return Math.round(Math.max(min, Math.min(max, Number.isFinite(width) ? width : 380)))
}

export function taskLabels(text: string): string[] {
  return [...new Set(text.split(",").map((label) => label.trim()).filter(Boolean))]
}

export function matchesTask(task: Task, query: string, label: string, project = ""): boolean {
  return (!label || taskLabels(task.labels).includes(label)) &&
    (!project || (task.project ? projectKey(task.project) : "none") === project) &&
    `${task.title} ${task.description} ${task.labels}`.toLowerCase().includes(query.trim().toLowerCase())
}

export function moveCard<T extends Task>(cards: readonly T[], id: string, status: Status, index?: number, options: { startedSession?: boolean } = {}): T[] {
  const card = cards.find((item) => item.id === id)
  if (card?.status === "open" && status === "progress" && !options.startedSession) return [...cards]
  if (!card || (card.status === status && index === undefined)) return [...cards]
  const remaining = cards.filter((item) => item.id !== id)
  const destination = remaining.filter((item) => item.status === status)
  const anchor = index === undefined ? undefined : destination[Math.max(0, index)]
  const position = anchor ? remaining.findIndex((item) => item.id === anchor.id) : remaining.length
  remaining.splice(position, 0, { ...card, status })
  return remaining
}

export function taskPrompt(card: Task): string {
  return [`Work on board task "${card.title}" (task_id: ${card.id}). Mark checkboxes as you complete.`, card.description].filter(Boolean).join("\n\n")
}
