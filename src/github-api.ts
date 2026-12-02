import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import { promisify } from "node:util"

const execute = promisify(execFile)

export type GitHubPRSnapshot = {
  state: "open" | "closed"
  draft: boolean
  merged: boolean
  title: string
  htmlUrl: string
  updatedAt: string
  reviews: Array<{ reviewer: string; state: string; submittedAt: string }>
  fingerprint: string
}

function parseJson<T>(value: string, label: string): T {
  try { return JSON.parse(value) as T }
  catch { throw new Error(`GitHub CLI returned invalid ${label} JSON`) }
}

export function normalizeGitHubPR(input: {
  pull: Record<string, unknown>
  reviews: Array<Record<string, unknown>>
}): GitHubPRSnapshot {
  const pull = input.pull
  if ((pull.state !== "open" && pull.state !== "closed") || typeof pull.draft !== "boolean" || typeof pull.merged !== "boolean" || typeof pull.title !== "string" || typeof pull.html_url !== "string" || typeof pull.updated_at !== "string") {
    throw new Error("GitHub returned an incomplete pull request record")
  }
  const reviews = input.reviews.flatMap((review) => {
    const reviewer = review.user && typeof review.user === "object" ? (review.user as Record<string, unknown>).login : undefined
    if (typeof reviewer !== "string" || typeof review.state !== "string" || typeof review.submitted_at !== "string") return []
    return [{ reviewer, state: review.state, submittedAt: review.submitted_at }]
  })
  const canonical: Omit<GitHubPRSnapshot, "fingerprint"> = { state: pull.state, draft: pull.draft, merged: pull.merged, title: pull.title, htmlUrl: pull.html_url, updatedAt: pull.updated_at, reviews }
  const lifecycle = { state: canonical.state, draft: canonical.draft, merged: canonical.merged, reviews: canonical.reviews }
  return { ...canonical, fingerprint: createHash("sha256").update(JSON.stringify(lifecycle)).digest("hex") }
}

async function ghApi<T>(path: string): Promise<T> {
  try {
    const { stdout } = await execute("gh", ["api", path], { windowsHide: true, timeout: 20_000, maxBuffer: 2 * 1024 * 1024 })
    return parseJson<T>(stdout, "API")
  } catch (error) {
    const cause = error as NodeJS.ErrnoException & { stderr?: string }
    if (cause.code === "ENOENT") throw new Error("GitHub CLI (gh) is not installed or is not available to OpenCode. Install GitHub CLI and run gh auth login.")
    const detail = cause.stderr?.trim().split(/\r?\n/).at(-1)
    throw new Error(detail ? `GitHub refresh failed: ${detail}` : `GitHub refresh failed: ${cause.message}`)
  }
}

export async function fetchGitHubPR(owner: string, repo: string, number: number): Promise<GitHubPRSnapshot> {
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo) || !Number.isSafeInteger(number) || number < 1) throw new Error("Invalid GitHub pull request identity")
  const base = `repos/${owner}/${repo}/pulls/${number}`
  const [pull, reviews] = await Promise.all([
    ghApi<Record<string, unknown>>(base),
    ghApi<Array<Record<string, unknown>>>(`${base}/reviews?per_page=100`),
  ])
  return normalizeGitHubPR({ pull, reviews })
}
