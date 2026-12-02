export type BoardRequestEvent = {
  operation: "request_event"
  sessionID: string
  input: {
    action: "asked" | "resolved"
    request_id: string
    session_id: string
    request_type?: "permission" | "decision"
    title?: string
    context?: string
  }
}

export function toBoardRequestEvent(event: { type: string; data?: Record<string, any> }): BoardRequestEvent | undefined {
  const data = event.data ?? {}
  let input: BoardRequestEvent["input"] | undefined
  if (event.type === "permission.asked") input = {
    action: "asked", request_id: `permission:${data.id}`, session_id: data.sessionID, request_type: "permission",
    title: data.action || "Permission request", context: [data.message, ...(data.resources ?? [])].filter(Boolean).join("\n"),
  }
  else if (event.type === "permission.replied") input = { action: "resolved", request_id: `permission:${data.requestID}`, session_id: data.sessionID }
  else if (event.type === "form.created") {
    const form = data.form ?? {}
    input = { action: "asked", request_id: `form:${form.id}`, session_id: form.sessionID, request_type: "decision", title: form.title || "Decision request", context: (form.fields ?? []).map((field: any) => [field.title ?? field.key, field.description].filter(Boolean).join(": ")).join("\n") }
  }
  else if (event.type === "form.replied" || event.type === "form.cancelled") input = { action: "resolved", request_id: `form:${data.id}`, session_id: data.sessionID }
  if (!input || typeof input.session_id !== "string" || !input.session_id || input.request_id.endsWith(":undefined")) return
  return { operation: "request_event", sessionID: input.session_id, input }
}
