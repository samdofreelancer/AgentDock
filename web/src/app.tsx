import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js"
import { marked } from "marked"

type Request = { id: string; sessionID: string; type: "permission" | "decision"; title: string; context: string; createdAt: number; resolvedAt?: number; source?: string }
type Link = { server: string; id: string }
type Task = { id: string; title: string; description?: string; labels: string; status: string; links: Link[]; requests?: Request[]; project?: { server?: string; directory: string; name?: string }; githubPR?: { url: string; number: number } }
type Board = { columns: { id: string; title: string; color: string }[]; tasks: Task[] }
type SessionPart = { type: string; text?: string; name?: string; state?: { status?: string; input?: unknown; content?: { text?: string }[]; error?: { message?: string } } }
type SessionMessage = { id: string; type: string; time?: { created?: number | string }; text?: string; summary?: string; content?: SessionPart[]; outcome?: string; error?: { message?: string }; model?: { id?: string; providerID?: string } }
type SessionReview = { session: { id: string; title: string; location?: { directory?: string }; time?: { created?: number | string; updated?: number | string } }; messages: SessionMessage[] }
type ChatModel = { id: string; providerID: string; name: string; enabled?: boolean; status?: string; variants?: { id: string }[] }
type PermissionRequest = { id: string; sessionID: string; action: string; resources: string[]; message?: string; source?: { messageID?: string; id?: string } }

const age = (timestamp: number) => {
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000))
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

async function api(operation: string, input: Record<string, unknown> = {}) {
  const response = await fetch("/api/board", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ operation, input }) })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`)
  return payload.result
}

async function readSession(sessionID: string): Promise<SessionReview> {
  const response = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: { session_id: sessionID } }) })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error || `Session request failed (${response.status})`)
  return payload
}

async function readModels(directory: string): Promise<ChatModel[]> {
  const response = await fetch("/api/session/models", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: { directory } }) })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error || `Model request failed (${response.status})`)
  return payload.models ?? []
}

async function startTaskSession(taskID: string, model: ChatModel) {
  const response = await fetch("/api/task/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: { task_id: taskID, model: { id: model.id, providerID: model.providerID } } }) })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error || `Could not start task (${response.status})`)
  return payload as { accepted: boolean; task_id: string; session_id: string; server: string; directory: string }
}

async function sendPrompt(sessionID: string, text: string, model: ChatModel) {
  const response = await fetch("/api/session/prompt", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: { session_id: sessionID, text, provider_id: model.providerID, model_id: model.id } }) })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error || `Prompt failed (${response.status})`)
  return payload as { accepted: boolean }
}

async function readPermissions(sessionID: string): Promise<PermissionRequest[]> {
  const response = await fetch("/api/session/permissions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: { session_id: sessionID } }) })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error || `Permission request failed (${response.status})`)
  return payload.permissions ?? []
}

async function replyPermission(sessionID: string, requestID: string, decision: "once" | "always" | "reject") {
  const response = await fetch("/api/session/permission/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: { session_id: sessionID, request_id: requestID, decision } }) })
  const payload = await response.json()
  if (!response.ok) throw new Error(payload.error || `Permission reply failed (${response.status})`)
}

function messageText(message: SessionMessage) {
  if (message.type === "user") return message.text || ""
  if (message.type === "compaction") return message.summary || "Context compacted"
  if (message.type === "idle") return message.outcome ? `Run ${message.outcome}` : "Run finished"
  return ""
}

function markdownHtml(source: string) {
  const rendered = marked.parse(source, { gfm: true, breaks: true }) as string
  const document = new DOMParser().parseFromString(rendered, "text/html")
  const allowed = new Set(["P", "BR", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "CODE", "STRONG", "EM", "DEL", "HR", "A", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD"])
  const clean = (node: ParentNode) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType !== Node.ELEMENT_NODE) continue
      const element = child as HTMLElement
      if (!allowed.has(element.tagName)) {
        clean(element)
        element.replaceWith(...element.childNodes)
        continue
      }
      const href = element.tagName === "A" ? element.getAttribute("href") : null
      for (const attribute of [...element.attributes]) element.removeAttribute(attribute.name)
      if (element.tagName === "A") {
        if (href && /^(https?:|mailto:)/i.test(href)) {
          element.setAttribute("href", href)
          element.setAttribute("target", "_blank")
          element.setAttribute("rel", "noopener noreferrer")
        }
      }
      clean(element)
    }
  }
  clean(document.body)
  return document.body.innerHTML
}

export default function App() {
  const [board, setBoard] = createSignal<Board>()
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal("")
  const [selected, setSelected] = createSignal<Task>()
  const [taskModels, setTaskModels] = createSignal<ChatModel[]>([])
  const [taskModel, setTaskModel] = createSignal("")
  const [taskModelsLoading, setTaskModelsLoading] = createSignal(false)
  const [startingTask, setStartingTask] = createSignal(false)
  const [taskActionError, setTaskActionError] = createSignal("")
  const [createOpen, setCreateOpen] = createSignal(false)
  const [createTitle, setCreateTitle] = createSignal("")
  const [createDescription, setCreateDescription] = createSignal("")
  const [createLabels, setCreateLabels] = createSignal("")
  const [creating, setCreating] = createSignal(false)
  const [createError, setCreateError] = createSignal("")
  const [query, setQuery] = createSignal("")
  const [inboxOpen, setInboxOpen] = createSignal(false)
  const [connected, setConnected] = createSignal(false)
  const [sessionReview, setSessionReview] = createSignal<SessionReview>()
  const [sessionLoading, setSessionLoading] = createSignal(false)
  const [sessionError, setSessionError] = createSignal("")
  const [chatModels, setChatModels] = createSignal<ChatModel[]>([])
  const [selectedModel, setSelectedModel] = createSignal("")
  const [chatInput, setChatInput] = createSignal("")
  const [sending, setSending] = createSignal(false)
  const [streamConnected, setStreamConnected] = createSignal(false)
  const [permissions, setPermissions] = createSignal<PermissionRequest[]>([])
  const [replyingPermission, setReplyingPermission] = createSignal("")
  const [followOutput, setFollowOutput] = createSignal(true)
  let sessionEvents: EventSource | undefined
  let transcriptElement: HTMLDivElement | undefined
  const launchContext = createMemo(() => {
    const task = selected()
    return task?.status === "open" ? `${task.id}\u0000${task.project?.directory ?? ""}` : ""
  })
  const requests = createMemo(() => (board()?.tasks ?? []).flatMap((task) => (task.requests ?? []).filter((request) => !request.resolvedAt).map((request) => ({ task, request }))).sort((a, b) => b.request.createdAt - a.request.createdAt))
  // OpenCode may emit multiple assistant message IDs during one execution (reasoning,
  // tool hand-offs, then final text). Present consecutive assistant parts as one turn.
  const displayMessages = createMemo(() => {
    const result: SessionMessage[] = []
    for (const message of sessionReview()?.messages ?? []) {
      const previous = result[result.length - 1]
      if (message.type === "assistant" && previous?.type === "assistant") {
        result[result.length - 1] = { ...previous, content: [...(previous.content ?? []), ...(message.content ?? [])], time: previous.time ?? message.time }
      } else result.push(message)
    }
    return result
  })

  const refresh = async () => {
    try {
      const result = await api("list") as Board
      setBoard(result)
      setError("")
      setConnected(true)
      if (selected()) setSelected(result.tasks.find((task) => task.id === selected()!.id))
    } catch (cause) {
      setConnected(false)
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally { setLoading(false) }
  }
  createEffect(() => {
    const context = launchContext()
    if (!context) {
      setTaskModels([]); setTaskModel(""); setTaskModelsLoading(false); setTaskActionError("")
      return
    }
    const [, directory] = context.split("\u0000")
    let active = true
    setTaskModelsLoading(true)
    setTaskActionError("")
    void readModels(directory).then((models) => {
      if (!active) return
      const available = models.filter((model) => model.id && model.providerID && model.enabled !== false && (!model.status || model.status === "active"))
      setTaskModels(available)
      setTaskModel(available[0] ? `${available[0].providerID}/${available[0].id}` : "")
    }).catch((cause) => {
      if (active) setTaskActionError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => { if (active) setTaskModelsLoading(false) })
    onCleanup(() => { active = false })
  })
  const launchSelectedTask = async () => {
    const task = selected()
    const model = taskModels().find((item) => `${item.providerID}/${item.id}` === taskModel())
    if (!task || !model || startingTask()) return
    setStartingTask(true)
    setTaskActionError("")
    try {
      const started = await startTaskSession(task.id, model)
      await refresh()
      setSelected(undefined)
      await openSession(started.session_id)
    } catch (cause) {
      setTaskActionError(cause instanceof Error ? cause.message : String(cause))
      await refresh()
    } finally { setStartingTask(false) }
  }
  const openSession = async (sessionID: string) => {
    sessionEvents?.close()
    sessionEvents = undefined
    setStreamConnected(false)
    setSessionReview(undefined)
    setSessionError("")
    setChatModels([])
    setSelectedModel("")
    setChatInput("")
    setPermissions([])
    setFollowOutput(true)
    setSessionLoading(true)
    try {
      const review = await readSession(sessionID)
      setSessionReview(review)
      void readPermissions(sessionID).then(setPermissions).catch((cause) => setSessionError(cause instanceof Error ? cause.message : String(cause)))
      const directory = review.session.location?.directory
      if (directory) {
        void readModels(directory).then((models) => {
          if (sessionReview()?.session.id !== sessionID) return
          setChatModels(models)
          const lastModel = [...review.messages].reverse().find((message) => message.type === "assistant" && message.model)?.model
          const current = lastModel && models.find((model) => model.id === lastModel.id && model.providerID === lastModel.providerID)
          setSelectedModel(current ? `${current.providerID}/${current.id}` : models[0] ? `${models[0].providerID}/${models[0].id}` : "")
        }).catch((cause) => setSessionError(cause instanceof Error ? cause.message : String(cause)))
      }
      const stream = new EventSource(`/api/session/events?session_id=${encodeURIComponent(sessionID)}`)
      sessionEvents = stream
      stream.onopen = () => setStreamConnected(true)
      stream.onerror = () => setStreamConnected(false)
      stream.onmessage = (incoming) => {
        const event = JSON.parse(incoming.data) as { type: string; data?: Record<string, any> }
        const data = event.data ?? {}
        if (data.sessionID !== sessionID) return
        if (event.type === "permission.asked") {
          setPermissions((current) => current.some((item) => item.id === data.id) ? current : [...current, { id: String(data.id), sessionID, action: String(data.action ?? "Permission request"), resources: Array.isArray(data.resources) ? data.resources.map(String) : [], message: typeof data.message === "string" ? data.message : undefined, source: data.source }])
        }
        if (event.type === "permission.replied") {
          setPermissions((current) => current.filter((item) => item.id !== data.requestID))
          void refresh()
        }
        if (event.type === "session.execution.started") setSending(true)
        if (event.type === "session.text.started") {
          setSessionReview((current) => {
            if (!current || current.session.id !== sessionID || current.messages.some((message) => message.id === data.assistantMessageID)) return current
            return { ...current, messages: [...current.messages, { id: data.assistantMessageID, type: "assistant", time: { created: Date.now() }, content: [] }] }
          })
        }
        if (event.type === "session.text.delta" || event.type === "session.reasoning.delta") {
          const messageID = data.assistantMessageID as string
          const partType = event.type === "session.text.delta" ? "text" : "reasoning"
          setSessionReview((current) => {
            if (!current || current.session.id !== sessionID) return current
            let found = false
            const messages = current.messages.map((message) => {
              if (message.id !== messageID) return message
              found = true
              const content = [...(message.content ?? [])]
              const index = content.findIndex((part) => part.type === partType)
              if (index < 0) content.push({ type: partType, text: String(data.delta ?? "") })
              else content[index] = { ...content[index], text: `${content[index].text ?? ""}${String(data.delta ?? "")}` }
              return { ...message, content }
            })
            if (!found) messages.push({ id: messageID, type: "assistant", content: [{ type: partType, text: String(data.delta ?? "") }] })
            return { ...current, messages }
          })
        }
        if (event.type === "session.tool.called") {
          setSessionReview((current) => {
            if (!current || current.session.id !== sessionID) return current
            const messages = current.messages.map((message) => message.id !== data.assistantMessageID ? message : { ...message, content: [...(message.content ?? []), { type: "tool", name: String(data.id ?? "Tool"), state: { status: "running", input: data.input } }] })
            return { ...current, messages }
          })
        }
        if (["session.tool.progress", "session.tool.success", "session.tool.failed"].includes(event.type)) {
          setSessionReview((current) => {
            if (!current || current.session.id !== sessionID) return current
            const messages = current.messages.map((message) => message.id !== data.assistantMessageID ? message : {
              ...message,
              content: (message.content ?? []).map((part) => part.name === data.id ? {
                ...part,
                state: {
                  ...part.state,
                  status: event.type === "session.tool.success" ? "completed" : event.type === "session.tool.failed" ? "error" : "running",
                  ...(event.type === "session.tool.success" ? { content: data.content } : {}),
                  ...(event.type === "session.tool.failed" ? { error: { message: String(data.error?.message ?? "Tool failed") } } : {}),
                },
              } : part),
            })
            return { ...current, messages }
          })
        }
        if (["session.idle", "session.execution.succeeded", "session.execution.failed", "session.execution.interrupted"].includes(event.type)) {
          setSending(false)
          void readSession(sessionID).then((latest) => {
            setSessionReview((current) => current?.session.id === sessionID ? latest : current)
          }).catch((cause) => setSessionError(cause instanceof Error ? cause.message : String(cause)))
        }
      }
    }
    catch (cause) { setSessionError(cause instanceof Error ? cause.message : String(cause)) }
    finally { setSessionLoading(false) }
  }
  const respondToPermission = async (request: PermissionRequest, decision: "once" | "always" | "reject") => {
    if (replyingPermission()) return
    setReplyingPermission(request.id)
    setSessionError("")
    try {
      await replyPermission(request.sessionID, request.id, decision)
      setPermissions((current) => current.filter((item) => item.id !== request.id))
      void refresh()
    } catch (cause) {
      setSessionError(cause instanceof Error ? cause.message : String(cause))
    } finally { setReplyingPermission("") }
  }
  createEffect(() => {
    displayMessages()
    if (followOutput()) requestAnimationFrame(() => { if (transcriptElement) transcriptElement.scrollTop = transcriptElement.scrollHeight })
  })
  const submitPrompt = async (event: SubmitEvent) => {
    event.preventDefault()
    const current = sessionReview()
    const text = chatInput().trim()
    const model = chatModels().find((item) => `${item.providerID}/${item.id}` === selectedModel())
    if (!current || !text || !model || sending()) return
    setSending(true)
    setFollowOutput(true)
    setSessionError("")
    setChatInput("")
    const pendingID = `pending-${Date.now()}`
    try {
      setSessionReview({ ...current, messages: [...current.messages, { id: pendingID, type: "user", time: { created: Date.now() }, text }] })
      await sendPrompt(current.session.id, text, model)
    } catch (cause) {
      setSessionReview((latest) => latest ? { ...latest, messages: latest.messages.filter((message) => message.id !== pendingID) } : latest)
      setChatInput(text)
      setSessionError(cause instanceof Error ? cause.message : String(cause))
    }
  }
  const submitCreateTask = async (event: SubmitEvent) => {
    event.preventDefault()
    const title = createTitle().trim()
    if (!title || creating()) return
    setCreating(true)
    setCreateError("")
    try {
      await api("create", { title, description: createDescription().trim(), labels: createLabels().trim() })
      await refresh()
      setCreateOpen(false)
      setCreateTitle("")
      setCreateDescription("")
      setCreateLabels("")
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : String(cause))
    } finally { setCreating(false) }
  }
  onMount(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 4000)
    return () => { clearInterval(timer); sessionEvents?.close() }
  })
  const filtered = (status: string) => (board()?.tasks ?? []).filter((task) => task.status === status && `${task.title} ${task.labels}`.toLowerCase().includes(query().toLowerCase()))

  return <main class="shell">
    <aside class="rail"><div class="brand-mark">A</div><div class="rail-active">▦</div><div class="rail-spacer"/><div class="avatar">G</div></aside>
    <section class="workspace">
      <header class="topbar"><div><div class="eyebrow">AGENT OPERATIONS</div><h1>Workboard</h1></div><div class="top-actions"><span class={`connection ${connected() ? "online" : "offline"}`}><i/> {connected() ? "OpenCode connected" : "OpenCode disconnected"}</span><button class="icon-button inbox-trigger" aria-label="Action Required" onClick={() => setInboxOpen(!inboxOpen())}>♧<Show when={requests().length}><b>{requests().length}</b></Show></button><button class="primary" onClick={() => { setCreateError(""); setCreateOpen(true) }}>＋ New task</button></div></header>
      <div class="toolbar"><div class="board-label"><span class="board-dot"/> Main board <span class="muted">· {board()?.tasks.length ?? 0} tasks</span></div><input value={query()} onInput={(event) => setQuery(event.currentTarget.value)} placeholder="Search tasks…"/><button class="icon-button" onClick={() => void refresh()} title="Refresh">↻</button></div>
      <Show when={error()}><div class="notice"><strong>Cannot reach AgentDock runtime</strong><span>{error()}</span><small>Keep OpenCode Desktop running with the AgentDock plugin enabled, then refresh.</small></div></Show>
      <Show when={!loading()} fallback={<div class="loading">Loading your board…</div>}>
        <div class="board-grid">
          <For each={board()?.columns ?? []}>{(column) => <section class="column"><header><span class="column-indicator" style={{ "--column-color": column.color.includes("success") ? "#6bbf91" : column.color.includes("warning") ? "#d9a75d" : column.color.includes("accent") ? "#a78bfa" : "#78a9e8" }}/><h2>{column.title}</h2><span class="count">{filtered(column.id).length}</span></header><div class="cards"><For each={filtered(column.id)}>{(task) => <button class={`task-card ${selected()?.id === task.id ? "selected" : ""}`} onClick={() => setSelected(task)}><strong>{task.title}</strong><Show when={task.labels}><div class="labels">{task.labels.split(",").filter(Boolean).map((label) => <span>{label.trim()}</span>)}</div></Show><div class="card-meta"><span>{task.links?.length ? `◉ ${task.links.length} session${task.links.length > 1 ? "s" : ""}` : "No session"}</span><Show when={(task.requests ?? []).some((request) => !request.resolvedAt)}><span class="needs-action">Needs action</span></Show></div></button>}</For><Show when={!filtered(column.id).length}><div class="empty-column">Nothing here yet</div></Show></div></section>}</For>
        </div>
      </Show>
    </section>
    <Show when={createOpen()}><div class="modal-backdrop" onClick={() => { if (!creating()) setCreateOpen(false) }}><form class="create-task-modal" onSubmit={submitCreateTask} onClick={(event) => event.stopPropagation()}><header><div><div class="eyebrow">WORKBOARD</div><h2>New task</h2></div><button class="icon-button" type="button" aria-label="Close" disabled={creating()} onClick={() => setCreateOpen(false)}>×</button></header><label for="new-task-title">Title</label><input id="new-task-title" autofocus required maxlength="200" value={createTitle()} onInput={(event) => setCreateTitle(event.currentTarget.value)} placeholder="What needs to be done?"/><label for="new-task-description">Description</label><textarea id="new-task-description" rows="5" value={createDescription()} onInput={(event) => setCreateDescription(event.currentTarget.value)} placeholder="Add context or acceptance criteria…"/><label for="new-task-labels">Labels</label><input id="new-task-labels" value={createLabels()} onInput={(event) => setCreateLabels(event.currentTarget.value)} placeholder="e.g. frontend, bug, urgent"/><Show when={createError()}><div class="form-error">{createError()}</div></Show><div class="modal-actions"><button type="button" class="secondary" disabled={creating()} onClick={() => setCreateOpen(false)}>Cancel</button><button class="primary" type="submit" disabled={creating() || !createTitle().trim()}>{creating() ? "Creating…" : "Create task"}</button></div></form></div></Show>
    <Show when={inboxOpen()}><><button class="dismiss" aria-label="Close inbox" onClick={() => setInboxOpen(false)}/><section class="inbox"><header><div><strong>Action Required</strong><small>{requests().length} pending requests</small></div><button class="icon-button" onClick={() => setInboxOpen(false)}>×</button></header><Show when={requests().length} fallback={<div class="empty-inbox">You're all caught up.</div>}><For each={requests()}>{({ task, request }) => <button class="inbox-row" onClick={() => { setSelected(undefined); setInboxOpen(false); void openSession(request.sessionID) }}><span class="request-type">{request.type}</span><strong>{task.title}</strong><span>{request.title} · {age(request.createdAt)}</span><small>{request.sessionID}</small></button>}</For></Show></section></></Show>
    <Show when={selected()}>{(task) => <><button class="detail-backdrop" onClick={() => { if (!startingTask()) setSelected(undefined) }}/><aside class="detail"><header><div><div class="eyebrow">TASK DETAILS</div><h2>{task().title}</h2></div><button class="icon-button" disabled={startingTask()} onClick={() => setSelected(undefined)}>×</button></header><div class="detail-body"><label>Status</label><p>{board()?.columns.find((column) => column.id === task().status)?.title ?? task().status}</p><label>Description</label><div class="description markdown-body" innerHTML={markdownHtml(task().description || "No description")}/><label>Project</label><p>{task().project?.name || task().project?.directory || "Current OpenCode project"}</p><Show when={task().status === "open"}><section class="start-session-panel"><strong>Start OpenCode session</strong><p>Create a session for this task, send its description as the initial instruction, and move it to In progress after OpenCode accepts the prompt.</p><label for="task-model">Model</label><select id="task-model" value={taskModel()} onChange={(event) => setTaskModel(event.currentTarget.value)} disabled={taskModelsLoading() || startingTask() || !taskModels().length}><For each={taskModels()}>{(model) => <option value={`${model.providerID}/${model.id}`}>{model.name} · {model.providerID}</option>}</For></select><Show when={taskModelsLoading()}><small>Loading available models…</small></Show><Show when={!taskModelsLoading() && !taskModels().length && !taskActionError()}><small>No chat models are available for this project.</small></Show><Show when={taskActionError()}><div class="form-error">{taskActionError()}</div></Show><button class="primary" onClick={() => void launchSelectedTask()} disabled={taskModelsLoading() || startingTask() || !taskModel()}>{startingTask() ? "Starting session…" : "▶ Start session"}</button></section></Show><label>Linked sessions</label><For each={task().links ?? []}>{(link) => <button class="session-link session-open" onClick={() => { setSelected(undefined); void openSession(link.id) }}><span>Open Session Review ↗</span><code>{link.id}</code><small>{link.server}</small></button>}</For><Show when={!task().links?.length}><p>No linked sessions</p></Show><label>Action requests</label><For each={(task().requests ?? []).filter((request) => !request.resolvedAt)}>{(request) => <div class="request-detail"><strong>{request.type}: {request.title}</strong><p>{request.context}</p><small>Waiting {age(request.createdAt)}</small></div>}</For></div></aside></>}</Show>
      <Show when={sessionLoading() || sessionError() || sessionReview()}><div class="review-backdrop" onClick={() => { if (!sending()) { sessionEvents?.close(); setSessionReview(undefined); setSessionError("") } }}/><section class="session-review"><header class="review-header"><div><div class="eyebrow">OPENCODE SESSION</div><h2>{sessionReview()?.session.title || "OpenCode session"}</h2><small>{sessionReview()?.session.location?.directory || "Loading session details"}</small></div><div class="review-actions"><span class={`stream-status ${streamConnected() ? "online" : "offline"}`}><i/>{streamConnected() ? "LIVE" : "CONNECTING"}</span><button class="icon-button" aria-label="Close Session" onClick={() => { if (!sending()) { sessionEvents?.close(); setSessionReview(undefined); setSessionError("") } }}>×</button></div></header><div class="review-content" ref={transcriptElement} onScroll={(event) => { const element = event.currentTarget; setFollowOutput(element.scrollHeight - element.scrollTop - element.clientHeight < 120) }}><Show when={sessionLoading()}><div class="loading">Loading session…</div></Show><Show when={sessionError()}><div class="notice">{sessionError()}</div></Show><Show when={permissions().length}><section class="permission-panel"><div class="permission-heading"><strong>Permission required</strong><span>{permissions().length} pending</span></div><For each={permissions()}>{(request) => <article class="permission-card"><div class="permission-action">{request.action}</div><Show when={request.message}><p>{request.message}</p></Show><Show when={request.resources.length}><ul>{request.resources.map((resource) => <li><code>{resource}</code></li>)}</ul></Show><div class="permission-actions"><button class="permission-reject" disabled={!!replyingPermission()} onClick={() => void respondToPermission(request, "reject")}>Reject</button><button disabled={!!replyingPermission()} onClick={() => void respondToPermission(request, "always")}>Always allow</button><button class="permission-approve" disabled={!!replyingPermission()} onClick={() => void respondToPermission(request, "once")}>{replyingPermission() === request.id ? "Sending…" : "Allow once"}</button></div></article>}</For></section></Show><For each={displayMessages()}>{(message) => <article class={`message message-${message.type}`}><div class="message-meta"><strong>{message.type === "user" ? "You" : message.type === "assistant" ? "Assistant" : message.type}</strong><time>{message.time?.created ? new Date(message.time.created).toLocaleString() : ""}</time></div><Show when={messageText(message)}><div class="markdown-body" innerHTML={markdownHtml(messageText(message))}/></Show><For each={(message.content ?? []).filter((part) => part.type === "text" || part.type === "reasoning" || part.type === "tool")}>{(part) => <Show when={part.type === "tool"} fallback={part.type === "reasoning" ? <details class="reasoning-block"><summary>Thinking</summary><div class="markdown-body" innerHTML={markdownHtml(part.text || "")}/></details> : <div class="markdown-body" innerHTML={markdownHtml(part.text || "")}/>}><details class="tool-call"><summary><span>Tool</span> {part.name || "Tool call"} <small>{part.state?.status || "unknown"}</small></summary><pre>{JSON.stringify(part.state?.input ?? {}, null, 2)}</pre><Show when={part.state?.content?.length}><pre>{part.state?.content?.map((item) => item.text || "").join("\n")}</pre></Show><Show when={part.state?.error?.message}><pre class="tool-error">{part.state?.error?.message}</pre></Show></details></Show>}</For><Show when={message.type === "idle" && message.error?.message}><p class="tool-error">{message.error?.message}</p></Show></article>}</For><Show when={sessionReview() && !sessionReview()!.messages.length}><div class="empty-inbox">No messages in this session.</div></Show></div><form class="session-composer" onSubmit={submitPrompt}><div class="composer-toolbar"><select aria-label="Model" value={selectedModel()} onChange={(event) => setSelectedModel(event.currentTarget.value)} disabled={sending() || !chatModels().length}><For each={chatModels()}>{(model) => <option value={`${model.providerID}/${model.id}`}>{model.name} · {model.providerID}</option>}</For></select><span>{sending() ? "Working…" : "Continue this session"}</span></div><textarea aria-label="Message" value={chatInput()} onInput={(event) => setChatInput(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }} placeholder="Message this session…" disabled={sending() || !chatModels().length || !streamConnected()}/><div class="composer-actions"><small>Enter to send · Shift + Enter for newline</small><button class="primary" type="submit" disabled={sending() || !chatInput().trim() || !selectedModel() || !streamConnected()}>{sending() ? "Working…" : "Send ↑"}</button></div></form></section></Show>
    <footer>AGENTDOCK WEB PREVIEW <span>·</span> OpenCode connected <span>·</span> Auto-refresh 4s</footer>
  </main>
}
