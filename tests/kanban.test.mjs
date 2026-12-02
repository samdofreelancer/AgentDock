import { test } from "node:test"
import assert from "node:assert/strict"
import { Schema } from "effect"
import { BoardSchema, BoardViewSchema, clampDetailWidth, columns, deleteColumn, detailWidthBounds, initialBoard, matchesTask, moveCard, normalizeOpenColumn, placeColumn, projectKey, taskIsRunning, taskLabels, taskPrompt, taskSessions, taskLinks, ensureWorkflowColumns, addTaskRequest, resolveTaskRequest, pendingRequests, pendingRequestInbox, latestReviews, applyGitHubSnapshot, reopenTask } from "../src/gui/kanban-model.ts"

const card = { id: "one", title: "Build board", description: "Keep tasks per workspace", labels: "ui, desktop", status: "open", session: "session-1" }

test("running state requires a linked session and a connected server reporting activity", () => {
  assert.equal(taskIsRunning(card, () => "running", true), true)
  assert.equal(taskIsRunning(card, () => "idle", true), false)
  assert.equal(taskIsRunning(card, () => undefined, true), false)
  assert.equal(taskIsRunning(card, () => "running", false), false)
  assert.equal(taskIsRunning({ ...card, session: "" }, () => "running", true), false)
  // Board placement and selection do not determine session activity.
  assert.equal(taskIsRunning({ ...card, status: "done" }, () => "running", true), true)
  assert.equal(taskIsRunning({ ...card, status: "progress" }, () => "idle", true), false)
})

test("multiple session links preserve legacy links, deduplicate, and round-trip", () => {
  assert.deepEqual(taskSessions(card), ["session-1"])
  const task = { ...card, sessions: ["session-2", "session-1", "", "session-2"] }
  assert.deepEqual(taskSessions(task), ["session-1", "session-2"])
  const board = { ...initialBoard(), cards: [task] }
  assert.deepEqual(Schema.decodeUnknownSync(BoardSchema)(board), board)
  assert.deepEqual(taskSessions({ session: "", sessions: [] }), [])
})

test("any linked running session activates the card, but unlinked activity does not", () => {
  const task = { ...card, sessions: ["session-2"] }
  assert.equal(taskIsRunning(task, (id) => id === "session-2" ? "running" : "idle", true), true)
  assert.equal(taskIsRunning(task, (id) => id === "unlinked" ? "running" : "idle", true), false)
  assert.equal(taskIsRunning(task, () => "running", false), false)
})

test("session links remain distinct across servers and do not follow project changes", () => {
  const task = { ...card, session: "", links: [{ id: "same", server: "one" }, { id: "same", server: "two" }], project: { server: "three", directory: "/project" } }
  assert.equal(taskLinks(task, "fallback").length, 2)
  assert.equal(taskIsRunning(task, (id, server) => server === "two" ? "running" : "idle", true), true)
  assert.deepEqual(taskLinks(task, "fallback").map((link) => link.server), ["one", "two"])
})

test("Action Required inbox groups unresolved requests by task and orders each task newest first", () => {
  const request = (id, sessionID, createdAt, resolvedAt) => ({ id, sessionID, type: "permission", title: id, context: "Review access", createdAt, ...(resolvedAt ? { resolvedAt } : {}) })
  const first = { ...card, requests: [request("older", "session-a", 10), request("newer", "session-a", 20), request("done", "session-b", 30, 40), request("other-session", "session-c", 15)] }
  const second = { ...card, id: "two", requests: [request("other", "session-d", 15)] }
  const inbox = pendingRequestInbox([first, { ...card, id: "clear", requests: [] }, second])
  assert.deepEqual(inbox.map((group) => group.task.id), ["one", "two"])
  assert.deepEqual(inbox[0].sessions.map((session) => session.sessionID), ["session-a", "session-c"])
  assert.deepEqual(inbox[0].sessions[0].requests.map((item) => item.id), ["newer", "older"])
  assert.deepEqual(inbox[0].sessions[1].requests.map((item) => item.id), ["other-session"])
  assert.deepEqual(inbox[1].sessions[0].requests.map((item) => item.id), ["other"])
  assert.equal(inbox.reduce((count, group) => count + group.sessions.reduce((total, session) => total + session.requests.length, 0), 0), 4)
})

test("projects filter one shared task collection and combine with search and labels", () => {
  const project = { server: "sidecar", directory: "/project" }
  const assigned = { ...card, project }
  assert.equal(matchesTask(assigned, "build", "ui", projectKey(project)), true)
  assert.equal(matchesTask(assigned, "", "", ""), true)
  assert.equal(matchesTask(assigned, "", "", "none"), false)
  assert.equal(matchesTask(card, "", "", "none"), true)
  assert.equal(matchesTask(assigned, "", "", projectKey({ ...project, server: "remote" })), false)
  assert.equal(matchesTask(assigned, "missing", "ui", projectKey(project)), false)
})

test("moving a task preserves its details and appends it to the destination", () => {
  const other = { ...card, id: "two", status: "progress" }
  const blocked = moveCard([card, other], "one", "progress")
  assert.deepEqual(blocked.map((item) => item.id), ["one", "two"])
  const result = moveCard([card, other], "one", "progress", undefined, { startedSession: true })
  assert.deepEqual(result.map((item) => item.id), ["two", "one"])
  assert.deepEqual(result[1], { ...card, status: "progress" })
  assert.equal(card.status, "open")
})

test("same-column and unknown-card drops leave ordering intact", () => {
  assert.deepEqual(moveCard([card], "one", "open"), [card])
  assert.deepEqual(moveCard([card], "missing", "done"), [card])
  assert.equal(columns.length, 5)
  assert.equal(columns[0].id, "open")
})

test("legacy Backlog and Ready columns and tasks migrate into one Open column", () => {
  const board = {
    columns: [
      { id: "backlog", title: "Backlog", color: "gray" },
      { id: "ready", title: "Ready", color: "blue" },
      { id: "progress", title: "In progress", color: "amber" },
    ],
    cards: [{ ...card, status: "backlog" }, { ...card, id: "ready-task", status: "ready" }, { ...card, id: "active", status: "progress" }],
  }
  const migrated = normalizeOpenColumn(board)
  assert.deepEqual(migrated.columns.map((column) => column.id), ["open", "progress", "review", "waiting-merge", "done"])
  assert.deepEqual(migrated.cards.map((task) => task.status), ["open", "open", "progress"])
  assert.deepEqual(migrated.cards.map((task) => task.id), ["one", "ready-task", "active"])
  assert.equal(normalizeOpenColumn(migrated), migrated)
})

test("workflow schema round-trips requests, GitHub PR and sync metadata", () => {
  const task = { ...card, requests: [{ id: "r1", sessionID: "s1", type: "permission", title: "Shell access", context: "npm test", createdAt: 1 }], githubPR: { url: "https://github.com/acme/app/pull/12", owner: "acme", repo: "app", number: 12 }, githubSync: { lastSyncedAt: 10, snapshot: { state: "open", draft: false, merged: false, title: "Feature", htmlUrl: "https://github.com/acme/app/pull/12", updatedAt: "2026-12-01T00:00:00Z", reviews: [], fingerprint: "abc" } } }
  assert.deepEqual(Schema.decodeUnknownSync(BoardSchema)({ ...initialBoard(), cards: [task] }).cards[0], task)
})

test("workflow migration adds missing built-ins but preserves task states and custom columns", () => {
  const board = { columns: [{ id: "custom", title: "Blocked", color: "gray" }, { id: "open", title: "Open", color: "blue" }, { id: "progress", title: "In progress", color: "amber" }], cards: [{ ...card, status: "custom" }, { ...card, id: "legacy", status: "legacy-status" }] }
  const migrated = ensureWorkflowColumns(board)
  assert.deepEqual(migrated.cards.map((item) => item.status), ["custom", "legacy-status"])
  assert.deepEqual(migrated.columns.map((item) => item.id), ["custom", "open", "progress", "review", "waiting-merge", "done"])
  assert.equal(ensureWorkflowColumns(migrated), migrated)
})

test("multiple explicit requests add and clear a blocker without changing In progress, Review or Waiting Merge", () => {
  const first = { id: "permission-1", sessionID: "s1", type: "permission", title: "Permission", context: "shell", createdAt: 1 }
  const second = { id: "decision-2", sessionID: "s2", type: "decision", title: "Decision", context: "Choose deployment target", createdAt: 2 }
  let cards = addTaskRequest([{ ...card, status: "progress" }], "one", first)
  cards = addTaskRequest(cards, "one", second)
  assert.equal(cards[0].status, "progress")
  assert.equal(cards[0].requests[0].source, "manual")
  assert.equal(pendingRequests(cards[0]).length, 2)
  cards = resolveTaskRequest(cards, "one", first.id, 3)
  assert.equal(cards[0].status, "progress")
  assert.equal(pendingRequests(cards[0]).length, 1)
  cards = resolveTaskRequest(cards, "one", second.id, 4)
  assert.equal(cards[0].status, "progress")
  assert.equal(pendingRequests(cards[0]).length, 0)
  for (const status of ["progress", "review", "waiting-merge"]) {
    const pending = addTaskRequest([{ ...card, status }], "one", { ...first, id: `request-${status}` })
    assert.equal(pending[0].status, status)
    assert.equal(resolveTaskRequest(pending, "one", `request-${status}`)[0].status, status)
  }
})

test("pending requests preserve progress through manual moves and legacy Action Required migration", () => {
  const request = { id: "p1", sessionID: "s1", type: "permission", title: "Approval", context: "write", createdAt: 1 }
  const task = { ...card, status: "review", requests: [request], links: [{ id: "s1", server: "sidecar" }] }
  assert.equal(moveCard([task], task.id, "progress")[0].status, "progress")
  assert.equal(resolveTaskRequest([{ ...task, status: "waiting-merge" }], task.id, request.id)[0].status, "waiting-merge")
  const legacy = { columns: [...initialBoard().columns.slice(0, 2), { id: "action-required", title: "Action Required", color: "red" }, ...initialBoard().columns.slice(2), { id: "custom", title: "Custom", color: "gray" }], cards: [{ ...task, status: "action-required" }, { ...card, id: "custom-task", status: "custom" }] }
  const migrated = ensureWorkflowColumns(legacy)
  assert.deepEqual(migrated.columns.map((column) => column.id), ["open", "progress", "review", "waiting-merge", "done", "custom"])
  assert.equal(migrated.cards[0].status, "progress")
  assert.deepEqual(migrated.cards[0].requests, task.requests)
  assert.equal(migrated.cards[1].status, "custom")
})

test("latest reviewer state wins and outstanding changes requested takes precedence", () => {
  const reviews = [
    { reviewer: "alice", state: "CHANGES_REQUESTED", submittedAt: "2026-12-01T10:00:00Z" },
    { reviewer: "alice", state: "APPROVED", submittedAt: "2026-12-01T11:00:00Z" },
    { reviewer: "bob", state: "APPROVED", submittedAt: "2026-12-01T10:30:00Z" },
  ]
  assert.deepEqual(latestReviews(reviews).map((item) => item.state).sort(), ["APPROVED", "APPROVED"])
  assert.equal(latestReviews([...reviews, { reviewer: "bob", state: "CHANGES_REQUESTED", submittedAt: "2026-12-01T12:00:00Z" }]).some((item) => item.state === "CHANGES_REQUESTED"), true)
})

test("GitHub PR transitions handle draft, ready, approval, changes, merge and unchanged snapshots", () => {
  const base = { ...card, status: "progress", githubPR: { url: "https://github.com/acme/app/pull/12", owner: "acme", repo: "app", number: 12 } }
  const snapshot = (fingerprint, options = {}) => ({ state: "open", draft: false, merged: false, title: "Feature", htmlUrl: base.githubPR.url, updatedAt: fingerprint, reviews: [], fingerprint, ...options })
  assert.equal(applyGitHubSnapshot(base, snapshot("draft", { draft: true })).status, "progress")
  const ready = applyGitHubSnapshot(base, snapshot("ready"))
  assert.equal(ready.status, "review")
  assert.equal(applyGitHubSnapshot(ready, snapshot("draft-again", { draft: true })).status, "review")
  const approved = applyGitHubSnapshot(ready, snapshot("approved", { reviews: [{ reviewer: "alice", state: "APPROVED", submittedAt: "2026-12-01T10:00:00Z" }] }))
  assert.equal(approved.status, "waiting-merge")
  const changes = applyGitHubSnapshot(approved, snapshot("changes", { reviews: [{ reviewer: "alice", state: "CHANGES_REQUESTED", submittedAt: "2026-12-01T11:00:00Z" }] }))
  assert.equal(changes.status, "progress")
  const merged = applyGitHubSnapshot(changes, snapshot("merged", { state: "closed", merged: true }))
  assert.equal(merged.status, "done")
  assert.equal(applyGitHubSnapshot(merged, snapshot("merged", { state: "closed", merged: true })).status, "done")
  assert.equal(applyGitHubSnapshot(base, snapshot("closed", { state: "closed" })).status, "progress")
  assert.equal(applyGitHubSnapshot(approved, snapshot("closed-unmerged", { state: "closed" })).status, "waiting-merge")
})

test("manual reopen survives unchanged merged polling while a new PR change can transition again", () => {
  const task = { ...card, status: "done", githubPR: { url: "https://github.com/acme/app/pull/12", owner: "acme", repo: "app", number: 12 }, githubSync: { snapshot: { state: "closed", draft: false, merged: true, title: "Feature", htmlUrl: "https://github.com/acme/app/pull/12", updatedAt: "now", reviews: [], fingerprint: "merged" } } }
  const reopened = reopenTask(task)
  assert.equal(reopened.status, "open")
  assert.equal(reopened.githubPR.number, 12)
  assert.equal(applyGitHubSnapshot(reopened, task.githubSync.snapshot).status, "open")
  assert.equal(applyGitHubSnapshot(reopened, { ...task.githubSync.snapshot, fingerprint: "new-state" }).status, "done")
})

test("GitHub PR URL parser rejects non-PR and non-GitHub destinations", async () => {
  const { parseGitHubPRUrl } = await import("../src/gui/kanban-model.ts")
  assert.deepEqual(parseGitHubPRUrl("https://github.com/owner/repo/pull/7"), { url: "https://github.com/owner/repo/pull/7", owner: "owner", repo: "repo", number: 7 })
  for (const url of ["http://github.com/owner/repo/pull/7", "https://github.com/owner/repo/issues/7", "https://evil.test/owner/repo/pull/7", "https://github.com/owner/repo/pull/0", "not a url"]) assert.throws(() => parseGitHubPRUrl(url), /GitHub|PR|number/)
})

test("task prompts identify the board task and request checklist updates before the unchanged description", () => {
  const instruction = 'Work on board task "Build board" (task_id: one). Mark checkboxes as you complete.'
  assert.equal(taskPrompt(card), `${instruction}\n\nKeep tasks per workspace`)
  assert.equal(taskPrompt({ ...card, description: "" }), instruction)
  const description = "- [ ] First\n- [x] Second\n\nKeep this **Markdown**."
  assert.equal(taskPrompt({ ...card, description }), `${instruction}\n\n${description}`)
})

test("cards can be reordered within a column in either direction", () => {
  const second = { ...card, id: "two" }
  const third = { ...card, id: "three" }
  const cards = [card, second, third]
  assert.deepEqual(moveCard(cards, "one", "open", 2).map((item) => item.id), ["two", "three", "one"])
  assert.deepEqual(moveCard(cards, "three", "open", 0).map((item) => item.id), ["three", "one", "two"])
  assert.deepEqual(cards.map((item) => item.id), ["one", "two", "three"])
})

test("cross-column drops insert at a chosen position without losing metadata", () => {
  const first = { ...card, id: "two", status: "progress" }
  const last = { ...card, id: "three", status: "progress" }
  const blocked = moveCard([card, first, last], "one", "progress", 1)
  assert.deepEqual(blocked.map((item) => item.id), ["one", "two", "three"])
  const result = moveCard([card, first, last], "one", "progress", 1, { startedSession: true })
  assert.deepEqual(result.map((item) => item.id), ["two", "one", "three"])
  assert.deepEqual(result[1], { ...card, status: "progress" })
  assert.equal(new Set(result.map((item) => item.id)).size, 3)
})

test("empty columns and out-of-range insertion positions are supported", () => {
  assert.deepEqual(moveCard([card], "one", "done", 0), [{ ...card, status: "done" }])
  const second = { ...card, id: "two" }
  assert.deepEqual(moveCard([card, second], "one", "open", 99).map((item) => item.id), ["two", "one"])
  assert.deepEqual(moveCard([card, second], "two", "open", -1).map((item) => item.id), ["two", "one"])
})

test("dynamic boards load tasks without timestamps and view preferences round-trip", () => {
  const board = { ...initialBoard(), cards: [card] }
  assert.deepEqual(Schema.decodeUnknownSync(BoardSchema)(board), board)
  const preferences = { collapsed: ["done", "open"], mode: "split" }
  assert.deepEqual(Schema.decodeUnknownSync(BoardViewSchema)(preferences), preferences)
})

test("board name is persisted and legacy boards without a name remain readable", () => {
  const board = { ...initialBoard(), name: "AgentDock Engineering", cards: [card] }
  assert.deepEqual(Schema.decodeUnknownSync(BoardSchema)(board), board)
  const legacy = { cards: [], columns: initialBoard().columns }
  assert.equal(Schema.decodeUnknownSync(BoardSchema)(legacy).name, undefined)
  assert.equal(initialBoard().name, "Board")
})

test("tasks with unnamed projects and explicit undefined optional fields survive save and reload", () => {
  const tasks = [
    { ...card, project: { server: "sidecar", directory: "/project", name: undefined }, sessions: [], updatedAt: undefined },
    { ...card, id: "no-project", project: undefined, sessions: undefined, links: undefined, updatedAt: Date.now() },
  ]
  const board = { ...initialBoard(), cards: tasks }
  const encoded = Schema.encodeSync(BoardSchema)(board)
  const stored = JSON.parse(JSON.stringify(encoded))
  const restored = Schema.decodeUnknownSync(BoardSchema)(stored)
  assert.equal(restored.cards.length, 2)
  assert.equal(restored.cards[0].project.directory, "/project")
  assert.equal(restored.cards[0].project.name, undefined)
  assert.equal(restored.cards[1].project, undefined)
  assert.equal(restored.cards[1].title, card.title)
})

test("fresh boards have independent column arrays and accept custom column IDs", () => {
  const first = initialBoard()
  const second = initialBoard()
  assert.notEqual(first.columns, second.columns)
  assert.equal(first.cards.length, 0)
  const custom = { id: "custom-column", title: "Blocked", color: "var(--v2-state-fg-danger)" }
  const board = { columns: [...first.columns, custom], cards: [{ ...card, status: custom.id }] }
  assert.deepEqual(Schema.decodeUnknownSync(BoardSchema)(board), board)
})

test("column reordering works both ways without changing IDs or task assignments", () => {
  const board = initialBoard()
  const down = placeColumn(board.columns, "open", 2)
  assert.deepEqual(down.map((column) => column.id), ["progress", "review", "open", "waiting-merge", "done"])
  assert.deepEqual(placeColumn(down, "open", 0).map((column) => column.id), board.columns.map((column) => column.id))
  assert.deepEqual(placeColumn(board.columns, "missing", 1), board.columns)
  assert.equal(card.status, "open")
})

test("column drag previews reserve exactly one slot without persisting intermediate order", () => {
  const saved = initialBoard().columns
  const preview = placeColumn(saved, "open", 2)
  assert.deepEqual(preview.map((column) => column.id), ["progress", "review", "open", "waiting-merge", "done"])
  assert.equal(new Set(preview.map((column) => column.id)).size, saved.length)
  assert.equal(saved[0].id, "open")
  assert.deepEqual(placeColumn(saved, "open", 0), saved)
  assert.equal(placeColumn(saved, "open", 999).at(-1).id, "open")
  assert.equal(placeColumn(saved, "done", -1)[0].id, "done")
})

test("deleting a populated column moves every task without losing its metadata", () => {
  const board = { ...initialBoard(), cards: [{ ...card, status: "open" }, { ...card, id: "two", status: "progress" }] }
  const result = deleteColumn(board, "open", "progress")
  assert.equal(result, board, "Open tasks cannot be bulk-moved into In progress")
  const moved = deleteColumn(board, "open", "done")
  assert.equal(moved.columns.some((column) => column.id === "open"), false)
  assert.equal(moved.cards.length, 2)
  assert.deepEqual(moved.cards[0], { ...card, status: "done" })
  assert.equal(board.cards[0].status, "open")
})

test("column deletion rejects orphaning tasks or deleting the last column", () => {
  const board = { ...initialBoard(), cards: [card] }
  assert.equal(deleteColumn(board, "open"), board)
  assert.equal(deleteColumn(board, "open", "open"), board)
  assert.equal(deleteColumn(board, "open", "missing"), board)
  const only = { columns: [board.columns[0]], cards: [] }
  assert.equal(deleteColumn(only, "open"), only)
  assert.equal(deleteColumn(board, "done").columns.length, 4)
})

test("label filters match complete labels and combine with case-insensitive search", () => {
  assert.deepEqual(taskLabels(" ui, desktop, ui, ,bug "), ["ui", "desktop", "bug"])
  assert.equal(matchesTask(card, "  BUILD  ", "desktop"), true)
  assert.equal(matchesTask(card, "", "desk"), false)
  assert.equal(matchesTask(card, "missing", "desktop"), false)
})

test("detail resizing keeps the board usable and clamps to the current panel width", () => {
  assert.deepEqual(detailWidthBounds(1000, "split"), { min: 280, max: 768 })
  assert.equal(clampDetailWidth(2000, 1000, "split"), 768)
  assert.equal(clampDetailWidth(100, 1000, "overlay"), 280)
  assert.equal(clampDetailWidth(460, 320, "overlay"), 296)
  assert.equal(clampDetailWidth(460, 200, "overlay"), 176)
  assert.equal(clampDetailWidth(460, 0, "overlay"), 0)
  assert.equal(clampDetailWidth(NaN, 1000, "split"), 380)
})

test("split and overlay widths can be persisted independently without breaking old preferences", () => {
  const settings = { collapsed: [], mode: "overlay", splitWidth: 420, overlayWidth: 560 }
  assert.deepEqual(Schema.decodeUnknownSync(BoardViewSchema)(settings), settings)
  assert.deepEqual(Schema.decodeUnknownSync(BoardViewSchema)({ collapsed: [], mode: "split" }), { collapsed: [], mode: "split" })
})
