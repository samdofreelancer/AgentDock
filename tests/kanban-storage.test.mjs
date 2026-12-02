import { test } from "node:test"
import assert from "node:assert/strict"
import { createRoot } from "solid-js"
import { globalBoard } from "../src/gui/kanban-storage.ts"

function host(seed) {
  const stores = new Map()
  return { storage: { store(key, options) {
    assert.equal(key, "kanban-v2")
    assert.equal(options.scope, "global")
    assert.equal(options.from, "plugin.opencode-desktop-showcase.kanban-v2")
    const scoped = JSON.stringify([key, options.scope])
    if (!stores.has(scoped)) stores.set(scoped, {
      value: structuredClone(seed ?? options.initial), ready: () => true,
      update(fn) { fn(this.value) },
    })
    return stores.get(scoped)
  } } }
}

test("shortcut and board share global task counts", () => {
  const ctx = host()
  const session = { id: "one", server: { id: "sidecar" }, directory: "/project" }
  const board = globalBoard(ctx)
  const shortcut = globalBoard(ctx)
  assert.equal(board, shortcut)
  assert.equal(shortcut.value.cards.length, 0)
  board.update((draft) => { draft.cards.push({ id: "task", status: "done" }) })
  assert.equal(shortcut.value.cards.length, 1)
  board.update((draft) => { draft.cards = [] })
  assert.equal(shortcut.value.cards.length, 0)
})

test("global storage is not scoped to a directory or server", () => {
  const ctx = host()
  const session = { server: { id: "sidecar" }, directory: "/project" }
  const board = globalBoard(ctx)
  board.update((draft) => { draft.cards.push({ id: "saved" }) })
  assert.equal(globalBoard(ctx), board)
  assert.equal(globalBoard(ctx).value.cards[0].id, "saved")
})

test("opening an existing board migrates Backlog and Ready tasks into Open", () => {
  const legacy = {
    columns: [
      { id: "backlog", title: "Backlog", color: "gray" },
      { id: "ready", title: "Ready", color: "blue" },
      { id: "progress", title: "In progress", color: "amber" },
    ],
    cards: [
      { id: "a", title: "A", description: "", labels: "", status: "backlog", session: "" },
      { id: "b", title: "B", description: "", labels: "", status: "ready", session: "" },
    ],
  }
  createRoot((dispose) => {
    const board = globalBoard(host(legacy))
    assert.deepEqual(board.value.columns.map((column) => column.id), ["open", "progress", "review", "waiting-merge", "done"])
    assert.deepEqual(board.value.cards.map((task) => task.status), ["open", "open"])
    dispose()
  })
})

test("opening a legacy Action Required board removes that column and preserves blockers and custom data", () => {
  const legacy = {
    columns: [
      { id: "open", title: "Open", color: "blue" },
      { id: "progress", title: "In progress", color: "amber" },
      { id: "action-required", title: "Action Required", color: "red" },
      { id: "review", title: "Review", color: "purple" },
      { id: "waiting-merge", title: "Waiting Merge", color: "amber" },
      { id: "done", title: "Done", color: "green" },
      { id: "custom", title: "Custom", color: "gray" },
    ],
    cards: [
      { id: "blocked", title: "Blocked", description: "keep", labels: "", status: "action-required", session: "s1", requests: [{ id: "p1", sessionID: "s1", type: "permission", title: "Allow write", context: "file", createdAt: 1 }] },
      { id: "custom-task", title: "Custom task", description: "", labels: "", status: "custom", session: "" },
    ],
  }
  createRoot((dispose) => {
    const board = globalBoard(host(legacy))
    assert.deepEqual(board.value.columns.map((column) => column.id), ["open", "progress", "review", "waiting-merge", "done", "custom"])
    assert.deepEqual(board.value.cards.map((task) => task.status), ["progress", "custom"])
    assert.deepEqual(board.value.cards.map((task) => task.id), ["blocked", "custom-task"])
    assert.deepEqual(board.value.cards[0].requests, legacy.cards[0].requests)
    assert.equal(board.value.cards[0].session, "s1")
    dispose()
  })
})
