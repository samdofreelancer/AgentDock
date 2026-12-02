import { test } from "node:test"
import assert from "node:assert/strict"
import { toBoardRequestEvent } from "../src/request-events.ts"

test("permission events map IDs and context from the OpenCode event payload", () => {
  assert.deepEqual(toBoardRequestEvent({ type: "permission.asked", data: { id: "p1", sessionID: "s1", action: "file write", message: "Allow write?", resources: ["/tmp/a"] } }), {
    operation: "request_event", sessionID: "s1", input: { action: "asked", request_id: "permission:p1", session_id: "s1", request_type: "permission", title: "file write", context: "Allow write?\n/tmp/a" },
  })
  assert.deepEqual(toBoardRequestEvent({ type: "permission.replied", data: { requestID: "p1", sessionID: "s1", reply: "once" } })?.input, { action: "resolved", request_id: "permission:p1", session_id: "s1" })
})

test("form events map created, replied and cancelled form IDs consistently", () => {
  assert.deepEqual(toBoardRequestEvent({ type: "form.created", data: { form: { id: "f1", sessionID: "s2", title: "Choose deploy", fields: [{ key: "target", title: "Target", description: "Where?" }] } } })?.input, {
    action: "asked", request_id: "form:f1", session_id: "s2", request_type: "decision", title: "Choose deploy", context: "Target: Where?",
  })
  assert.deepEqual(toBoardRequestEvent({ type: "form.replied", data: { id: "f1", sessionID: "s2", answer: { target: "prod" } } })?.input, { action: "resolved", request_id: "form:f1", session_id: "s2" })
  assert.deepEqual(toBoardRequestEvent({ type: "form.cancelled", data: { id: "f1", sessionID: "s2" } })?.input, { action: "resolved", request_id: "form:f1", session_id: "s2" })
})

test("unrelated and malformed host events are ignored", () => {
  assert.equal(toBoardRequestEvent({ type: "session.text.delta", data: { sessionID: "s1", text: "please approve" } }), undefined)
  assert.equal(toBoardRequestEvent({ type: "form.replied", data: { sessionID: "s1" } }), undefined)
})
