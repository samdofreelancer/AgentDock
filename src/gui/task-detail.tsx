import { For, Show, createSignal, onCleanup, onMount } from "solid-js"
import { usePlugin, type MountedSession } from "@opencode/plugin/gui"
import { projectTitle, taskLabels, taskLinks, pendingRequests, latestReviews, parseGitHubPRUrl, type Column, type Status, type Task, type SessionLink } from "./kanban-model"
import { TaskMarkdown } from "./task-markdown-view"
import { openBoardBesideSession } from "./start-session"
import type { SessionModel } from "../session-model"

export function TaskDetail(props: {
  task: Task; session: MountedSession; columns: readonly Column[]
  focusRequestID?: string
  close(): void; edit(): void; remove(): void; move(status: Status): void; start(model?: SessionModel): Promise<void>
  update(fields: Partial<Pick<Task, "description" | "session" | "sessions" | "links" | "githubPR" | "githubSync">>): void
  resolveRequest(id: string): void
}) {
  const ctx = usePlugin()
  const ui = ctx.ui
  const [starting, setStarting] = createSignal(false)
  const [models, setModels] = createSignal<Array<{ id: string; providerID: string; name: string; variants: Array<{ id: string }> }>>([])
  const [model, setModel] = createSignal<SessionModel>()
  const [loadingModels, setLoadingModels] = createSignal(false)
  const [modelPickerOpen, setModelPickerOpen] = createSignal(false)
  const [modelSearch, setModelSearch] = createSignal("")
  const [prUrl, setPrUrl] = createSignal(props.task.githubPR?.url ?? "")
  const filteredModels = () => {
    const query = modelSearch().trim().toLocaleLowerCase()
    if (!query) return models()
    return models().filter((item) => `${item.name} ${item.id} ${item.providerID}`.toLocaleLowerCase().includes(query))
  }
  const linked = () => taskLinks(props.task, props.session.server.id)
  const linkedTitle = (link: SessionLink) => ctx.servers.get(link.server)?.data.session.list()
    .find((session) => session.id === link.id)?.title || `Session ${link.id}`
  const setLinks = (links: SessionLink[]) => props.update({ session: "", sessions: [], links })
  const currentLinked = () => linked().some((link) => link.id === props.session.id && link.server === props.session.server.id)
  let element: HTMLElement | undefined
  onMount(() => {
    element?.focus()
    if (!props.focusRequestID) return
    const request = [...(element?.querySelectorAll<HTMLElement>("[data-request-id]") ?? [])].find((item) => item.dataset.requestId === props.focusRequestID)
    request?.scrollIntoView({ block: "center" })
    request?.focus()
  })
  onMount(() => {
    let active = true
    setLoadingModels(true)
    void (async () => {
      try {
        const server = ctx.servers.get(props.task.project?.server ?? props.session.server.id)
        if (!server?.connected) throw new Error("Workspace server is disconnected")
        const directory = props.task.project?.directory ?? props.session.location?.directory
        const result = await server.client.model.list({ ...(directory ? { location: { directory } } : {}), types: ["chat"] })
        if (!active) return
        const available = result.data.filter((item) => item.enabled && item.status === "active")
        setModels(available.map((item) => ({ id: item.id, providerID: item.providerID, name: item.name, variants: item.variants ?? [] })))
        const current = await server.client.session.get({ sessionID: props.session.id })
        if (!active) return
        const currentModel = current.model
        const initial = currentModel && available.find((item) => item.id === currentModel.id && item.providerID === currentModel.providerID)
        const fallback = initial ?? available[0]
        if (fallback) setModel({ id: fallback.id, providerID: fallback.providerID, ...(initial && currentModel?.variant ? { variant: currentModel.variant } : {}) })
      } catch (error) {
        if (active) ctx.toast.show({ title: "Could not load models", description: error instanceof Error ? error.message : String(error), variant: "error" })
      } finally { if (active) setLoadingModels(false) }
    })()
    onCleanup(() => { active = false })
  })
  return <aside ref={element} tabIndex={-1} class="sc-task-detail" aria-label={`Task details: ${props.task.title}`} onKeyDown={(event) => {
    if (event.key === "Escape" && !event.defaultPrevented) { event.stopPropagation(); props.close() }
  }}>
    <header class="sc-detail-toolbar"><span>Task details</span><div class="sc-actions">
      <ui.Tooltip value="Close task"><ui.IconButton icon="close" label="Close task" variant="ghost" onClick={props.close} /></ui.Tooltip>
    </div></header>
    <div class="sc-detail-body">
      <div class="sc-detail-summary">
        <div class="sc-detail-title"><h2>{props.task.title}</h2><div class="sc-actions"><ui.Tooltip value="Edit task"><ui.IconButton icon="edit" label="Edit task" variant="ghost" onClick={props.edit} /></ui.Tooltip><span class="sc-detail-remove"><ui.Tooltip value="Delete task"><ui.IconButton icon="trash" label="Delete task" variant="ghost" onClick={props.remove} /></ui.Tooltip></span></div></div>
        <div class="sc-detail-meta"><ui.Menu label={props.columns.find((column) => column.id === props.task.status)?.title ?? "Choose column"} trigger="button" items={props.columns.map((column) => ({ label: column.title, disabled: column.id === props.task.status || (props.task.status === "open" && column.id === "progress"), onSelect: () => props.move(column.id) }))} />
          <div class="sc-task-labels"><For each={taskLabels(props.task.labels)}>{(label) => <span>{label}</span>}</For></div>
        </div>
        <Show when={props.task.status === "done"}><ui.Button size="small" onClick={() => props.move("open")}>Reopen task</ui.Button></Show>
        <div class="sc-detail-info">
          <span title={props.task.project?.directory}>{props.task.project ? `Project: ${projectTitle(props.task.project)}` : "No project · new sessions use the currently open project"}</span>
          <Show when={props.task.updatedAt}><time dateTime={new Date(props.task.updatedAt!).toISOString()} title={new Date(props.task.updatedAt!).toLocaleString()}>Updated {new Date(props.task.updatedAt!).toLocaleDateString()}</time></Show>
        </div>
      </div>
      <section class="sc-detail-section"><h3>Human requests</h3>
        <Show when={pendingRequests(props.task).length} fallback={<p>No pending Permission or Decision requests.</p>}>
          <For each={pendingRequests(props.task)}>{(request) => <div class="sc-workflow-request" data-request-id={request.id} tabIndex={-1}>
            <div><strong>{request.type === "permission" ? "Permission" : "Decision"}: {request.title}</strong><p>{request.context || "No additional context"}</p><small>Session {request.sessionID}</small></div>
            <Show when={request.source === "host"} fallback={<ui.Button size="small" onClick={() => props.resolveRequest(request.id)}>Mark resolved</ui.Button>}>
              <ui.Button size="small" disabled={!taskLinks(props.task, props.session.server.id).some((link) => link.id === request.sessionID)} onClick={() => {
                const link = taskLinks(props.task, props.session.server.id).find((item) => item.id === request.sessionID)
                if (link) void openBoardBesideSession(ctx, link.server, link.id)
              }}>Open session to respond</ui.Button>
            </Show>
          </div>}</For>
        </Show>
      </section>
      <section class="sc-detail-section"><h3>GitHub pull request</h3>
        <Show when={props.task.githubPR} fallback={<p>Link one primary GitHub PR to synchronize review and merge status.</p>}>
          <a href={props.task.githubPR!.url} target="_blank" rel="noreferrer">{props.task.githubPR!.owner}/{props.task.githubPR!.repo} #{props.task.githubPR!.number}</a>
          <Show when={props.task.githubSync?.snapshot}><div class="sc-detail-info"><span>{props.task.githubSync!.snapshot!.title}</span><span>{(() => { const snapshot = props.task.githubSync!.snapshot!; const reviews = latestReviews(snapshot.reviews); const review = reviews.some((item) => item.state === "CHANGES_REQUESTED") ? "Changes requested" : reviews.some((item) => item.state === "APPROVED") ? "Approved" : "Awaiting review"; return snapshot.merged ? "Merged" : snapshot.state === "closed" ? "Closed · unmerged" : snapshot.draft ? "Draft" : `Open · ${review}` })()}</span></div></Show>
          <Show when={props.task.githubSync?.lastSyncedAt}><small>Last synced {new Date(props.task.githubSync!.lastSyncedAt!).toLocaleString()}</small></Show>
          <Show when={!props.task.githubSync?.lastSyncedAt || Date.now() - props.task.githubSync.lastSyncedAt! > 120_000 || props.task.githubSync?.lastError}><small class="sc-workflow-error">Sync status: stale or not yet synchronized</small></Show>
          <Show when={props.task.githubSync?.lastError}><p class="sc-workflow-error">Sync issue: {props.task.githubSync!.lastError}. Last known PR state is retained.</p></Show>
          <ui.Button size="small" variant="ghost" onClick={() => { props.update({ githubPR: undefined, githubSync: undefined }); setPrUrl("") }}>Unlink PR</ui.Button>
        </Show>
        <div class="sc-editor-field"><span>{props.task.githubPR ? "Replace PR URL" : "GitHub PR URL"}</span><input class="sc-model-picker-search" type="url" value={prUrl()} onInput={(event) => setPrUrl(event.currentTarget.value)} placeholder="https://github.com/owner/repo/pull/123" /></div>
        <ui.Button size="small" disabled={!prUrl().trim() || prUrl().trim() === props.task.githubPR?.url} onClick={() => {
          try { props.update({ githubPR: parseGitHubPRUrl(prUrl()), githubSync: undefined }) }
          catch (error) { ctx.toast.show({ title: "Invalid GitHub PR URL", description: error instanceof Error ? error.message : String(error), variant: "error" }) }
        }}>Save PR link</ui.Button>
      </section>
      <section class="sc-detail-section"><h3>Description</h3><Show when={props.task.description} fallback={<p>No description yet. Edit the task to add context.</p>}><TaskMarkdown text={props.task.description} update={(description) => props.update({ description })} /></Show></section>
      <section class="sc-detail-section"><h3>Linked sessions</h3><p>Start a new session to move this task from Open to In progress, or link the current session without changing its status.</p>
        <For each={linked()}>{(link) => <div class="sc-linked-session">
          <ui.Tooltip value={`Open session: ${linkedTitle(link)}`}><ui.Button size="small" icon="arrow-up-right" aria-label={`Open session: ${linkedTitle(link)}`} onClick={() => {
            ctx.tabs.open(link, { focus: true })
            void openBoardBesideSession(ctx, link.server, link.id)
          }}><span class="sc-linked-session-title">{linkedTitle(link)}</span></ui.Button></ui.Tooltip>
          <ui.Tooltip value="Unlink session from task"><ui.IconButton icon="close" label={`Unlink ${linkedTitle(link)} from task`} size="small" variant="ghost" onClick={() => setLinks(linked().filter((item) => item.id !== link.id || item.server !== link.server))} /></ui.Tooltip>
        </div>}</For>
        <div class="sc-editor-field"><span>Model for new session</span>
          <button type="button" class="sc-model-picker-trigger" aria-haspopup="listbox" aria-expanded={modelPickerOpen()} disabled={loadingModels() || !models().length || starting()} onClick={() => { setModelPickerOpen((open) => !open); setModelSearch("") }}>
            <span>{loadingModels() ? "Loading models…" : models().find((item) => item.id === model()?.id && item.providerID === model()?.providerID)?.name ?? "Select model"}</span>
            <span aria-hidden="true">{modelPickerOpen() ? "▴" : "▾"}</span>
          </button>
          <Show when={modelPickerOpen()}>
            <input class="sc-model-picker-search" type="search" aria-label="Search models" placeholder="Search by model or provider…" value={modelSearch()} onInput={(event) => setModelSearch(event.currentTarget.value)} />
            <div class="sc-model-picker-list" role="listbox" aria-label="Available models">
              <For each={filteredModels()}>{(item) => <button type="button" role="option" aria-selected={item.id === model()?.id && item.providerID === model()?.providerID} onClick={() => { setModel({ id: item.id, providerID: item.providerID }); setModelPickerOpen(false); setModelSearch("") }}>
                <span>{item.name}</span><Show when={item.id === model()?.id && item.providerID === model()?.providerID}><span aria-hidden="true">✓</span></Show>
              </button>}</For>
              <Show when={!filteredModels().length}><div class="sc-model-picker-empty">No models match “{modelSearch()}”</div></Show>
            </div>
          </Show>
          <Show when={model() && models().find((item) => item.id === model()!.id && item.providerID === model()!.providerID)?.variants.length}><ui.Menu label={model()?.variant ?? "Default variant"} trigger="button" items={[{ label: "Default variant", onSelect: () => setModel((current) => current ? { id: current.id, providerID: current.providerID } : current) }, ...(models().find((item) => item.id === model()?.id && item.providerID === model()?.providerID)?.variants ?? []).map((variant) => ({ label: variant.id, onSelect: () => setModel((current) => current ? { ...current, variant: variant.id } : current) }))]} /></Show>
        </div>
        <div class="sc-actions"><ui.Button size="small" icon="new-session" busy={starting()} disabled={loadingModels() || !model()} onClick={async () => {
          setStarting(true)
          try { await props.start(model()) } finally { setStarting(false) }
        }}>Start session</ui.Button>
          <ui.Button size="small" icon="link" disabled={currentLinked()} onClick={() => { if (!currentLinked()) setLinks([...linked(), { id: props.session.id, server: props.session.server.id }]) }}>Link current session</ui.Button>
        </div>
      </section>
    </div>
  </aside>
}
