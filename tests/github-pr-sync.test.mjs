import { test } from "node:test"
import assert from "node:assert/strict"
import { applyGitHubRefresh, refreshTaskPR } from "../src/gui/kanban-model.ts"

const pr = { url: "https://github.com/acme/app/pull/7", owner: "acme", repo: "app", number: 7 }
const snapshot = (fingerprint, values = {}) => ({
  state: "open", draft: false, merged: false, title: "Feature", htmlUrl: pr.url,
  updatedAt: "2026-12-01T10:00:00Z", reviews: [], fingerprint, ...values,
})

test("mocked PR refresh applies the fetched snapshot to the latest task state", async () => {
  const task = { id: "task", title: "Feature", description: "", labels: "", status: "progress", session: "", githubPR: pr }
  const result = await refreshTaskPR(task, async () => snapshot("ready"))
  const manuallyMoved = { ...task, status: "blocked" }
  const applied = applyGitHubRefresh(manuallyMoved, result, 123)
  assert.equal(applied.status, "blocked", "a stale refresh must not overwrite a manual move made while the request was in flight")
  assert.equal(applied.githubSync.lastSyncedAt, 123)
  assert.equal(applied.githubSync.snapshot.fingerprint, "ready")
})

test("failed PR refresh retains the last successful snapshot and sync timestamp", async () => {
  const previous = snapshot("last-good")
  const task = { id: "task", title: "Feature", description: "", labels: "", status: "review", session: "", githubPR: pr, githubSync: { snapshot: previous, lastSyncedAt: 100 } }
  const result = await refreshTaskPR(task, async () => { throw new Error("GitHub rate limit exceeded") })
  const failed = applyGitHubRefresh(task, result, 200)
  assert.equal(failed.status, "review")
  assert.equal(failed.githubSync.snapshot.fingerprint, "last-good")
  assert.equal(failed.githubSync.lastSyncedAt, 100)
  assert.equal(failed.githubSync.lastError, "GitHub rate limit exceeded")
})

test("refresh skips tasks without a linked PR", async () => {
  const task = { id: "task", title: "No PR", description: "", labels: "", status: "progress", session: "" }
  assert.equal(await refreshTaskPR(task, async () => { throw new Error("must not fetch") }), undefined)
})
