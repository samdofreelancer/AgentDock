import { test } from "node:test"
import assert from "node:assert/strict"
import { normalizeGitHubPR } from "../src/github-api.ts"

test("GitHub API normalization keeps submitted reviews and creates a stable fingerprint", () => {
  const pull = { state: "open", draft: false, merged: false, title: "Feature", html_url: "https://github.com/acme/app/pull/7", updated_at: "2026-12-01T10:00:00Z" }
  const reviews = [
    { user: { login: "alice" }, state: "APPROVED", submitted_at: "2026-12-01T10:00:00Z" },
    { user: { login: "bob" }, state: "COMMENTED", submitted_at: null },
    { user: { login: "bob" }, state: "CHANGES_REQUESTED", submitted_at: "2026-12-01T11:00:00Z" },
  ]
  const first = normalizeGitHubPR({ pull, reviews })
  const second = normalizeGitHubPR({ pull, reviews })
  assert.equal(first.state, "open")
  assert.deepEqual(first.reviews, [
    { reviewer: "alice", state: "APPROVED", submittedAt: "2026-12-01T10:00:00Z" },
    { reviewer: "bob", state: "CHANGES_REQUESTED", submittedAt: "2026-12-01T11:00:00Z" },
  ])
  assert.equal(first.fingerprint, second.fingerprint)
  assert.equal(normalizeGitHubPR({ pull: { ...pull, title: "Renamed", updated_at: "2026-12-01T12:00:00Z" }, reviews }).fingerprint, first.fingerprint)
})

test("GitHub API normalization rejects incomplete PR payloads", () => {
  assert.throws(() => normalizeGitHubPR({ pull: { state: "open" }, reviews: [] }), /incomplete pull request/)
})
