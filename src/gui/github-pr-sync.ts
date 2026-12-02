import { createEffect, onCleanup, untrack } from "solid-js"
import type { Context } from "@opencode/plugin/gui"
import { BoardBridge } from "../rpc.ts"
import { applyGitHubRefresh, refreshTaskPR, type GitHubSnapshot } from "./kanban-model.ts"
import type { BoardStore } from "./kanban-storage.ts"

const POLL_INTERVAL_MS = 60_000
const REQUEST_TIMEOUT_MS = 25_000

async function publicSnapshot(owner: string, repo: string, number: number): Promise<GitHubSnapshot> {
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${number}`
  const headers = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" }
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  const [pullResponse, reviewsResponse] = await Promise.all([
    fetch(base, { headers, signal }), fetch(`${base}/reviews?per_page=100`, { headers, signal }),
  ])
  if (!pullResponse.ok) throw new Error(`GitHub public API returned ${pullResponse.status} for pull request`)
  if (!reviewsResponse.ok) throw new Error(`GitHub public API returned ${reviewsResponse.status} for reviews`)
  const pull = await pullResponse.json() as Record<string, any>
  const reviews = await reviewsResponse.json() as Array<Record<string, any>>
  const normalizedReviews = reviews.flatMap((review) => typeof review.user?.login === "string" && typeof review.state === "string" && typeof review.submitted_at === "string"
    ? [{ reviewer: review.user.login, state: review.state, submittedAt: review.submitted_at }] : [])
  const canonical = { state: pull.state, draft: pull.draft, merged: pull.merged, title: pull.title, htmlUrl: pull.html_url, updatedAt: pull.updated_at, reviews: normalizedReviews }
  if ((canonical.state !== "open" && canonical.state !== "closed") || typeof canonical.draft !== "boolean" || typeof canonical.merged !== "boolean" || typeof canonical.title !== "string" || typeof canonical.htmlUrl !== "string" || typeof canonical.updatedAt !== "string") throw new Error("GitHub public API returned an incomplete pull request")
  const lifecycle = { state: canonical.state, draft: canonical.draft, merged: canonical.merged, reviews: canonical.reviews }
  const fingerprint = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(lifecycle)))
  const hex = [...new Uint8Array(fingerprint)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
  return { ...canonical, fingerprint: hex }
}

export function startGitHubPRSync(ctx: Context, board: BoardStore) {
  createEffect(() => {
    if (!board.ready()) return
    let active = true
    const inFlight = new Set<string>()
    const sync = async () => {
      const tasks = untrack(() => board.value?.cards.filter((task) => task.githubPR) ?? [])
      const servers = ctx.servers.list().map((id) => ctx.servers.get(id)).filter((server) => server?.connected)
      const fetches = new Map<string, ReturnType<typeof refreshTaskPR>>()
      for (const task of tasks) {
        if (!active) return
        const pr = task.githubPR!
        const key = `${pr.owner}/${pr.repo}#${pr.number}`
        if (inFlight.has(key)) continue
        inFlight.add(key)
        try {
          const preferred = task.project?.server ?? task.links?.[0]?.server
          const server = servers.find((item) => item!.id === preferred) ?? servers[0]
          let fetch = fetches.get(key)
          if (!fetch) {
            fetch = refreshTaskPR(task, async (identity) => {
              if (server) {
                try {
                  const rpc = server.client.rpc(BoardBridge)
                  return await rpc.github({ owner: identity.owner, repo: identity.repo, number: identity.number }, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }) as GitHubSnapshot
                } catch (error) {
                  try { return await publicSnapshot(identity.owner, identity.repo, identity.number) }
                  catch { throw error }
                }
              }
              return publicSnapshot(identity.owner, identity.repo, identity.number)
            })
            fetches.set(key, fetch)
          }
          const refreshed = await fetch
          if (!active || !refreshed) return
          board.update((draft) => {
            const current = draft.cards.find((item) => item.id === task.id)
            if (!current?.githubPR || current.githubPR.owner !== pr.owner || current.githubPR.repo !== pr.repo || current.githubPR.number !== pr.number) return
            Object.assign(current, applyGitHubRefresh(current, refreshed), { updatedAt: Date.now() })
          })
        } catch (error) {
          if (!active) return
          const message = error instanceof Error ? error.message : String(error)
          board.update((draft) => {
            const current = draft.cards.find((item) => item.id === task.id)
            if (!current?.githubPR || current.githubPR.owner !== pr.owner || current.githubPR.repo !== pr.repo || current.githubPR.number !== pr.number) return
            current.githubSync = { ...current.githubSync, lastError: message }
          })
        } finally { inFlight.delete(key) }
      }
    }
    void sync()
    const timer = setInterval(() => { void sync() }, POLL_INTERVAL_MS)
    onCleanup(() => { active = false; clearInterval(timer) })
  })
}
