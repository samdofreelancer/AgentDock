# AgentDock Web Preview

The first standalone web UI runs alongside the OpenCode Desktop plugin. It does not replace or modify the plugin UI.

## Run locally

1. Keep OpenCode Desktop running with the AgentDock plugin enabled.
2. Run `npm run web:dev` from the repository root.
3. Open <http://127.0.0.1:4173>.

The Vite development server exposes same-origin `/api/board` and `/api/session*` proxies. It reads the existing local Control API token on the server side and forwards requests to `127.0.0.1:43127`; the token is never sent to the browser. The Control API remains bound to loopback. Session events are forwarded as a scoped Server-Sent Events stream; the browser never receives the Control API token.

## Current scope

- Reads the existing Desktop-owned board and refreshes every four seconds.
- Creates tasks in the Open column with an optional description and comma-separated labels. Creation is enabled as the only Web App mutation by default; other board mutations remain opt-in through `AGENTDOCK_CONTROL_ALLOW_WRITES=true` (deletion additionally requires `AGENTDOCK_CONTROL_ALLOW_DELETE=true`).
- Renders workflow columns, task cards, task details, linked session identifiers, and the Action Required inbox.
- Opening a session loads its transcript once. The transcript is not polled or reloaded on a timer.
- The session workspace has a model picker and chat composer. Sending a prompt switches the selected model on the same OpenCode session and streams OpenCode text/reasoning/tool/execution events into the transcript. A single transcript refresh happens at the end of a run to reconcile the final message/part state; there is no periodic session polling.
- Pending OpenCode permission requests are loaded when a session opens and streamed live while it is open. Session Review exposes OpenCode-native **Allow once**, **Always allow**, and **Reject** actions; replies are sent through the Desktop plugin runtime and the host event resolves the matching Action Required item.
- Decision forms are currently surfaced as Action Required metadata only; interactive form rendering/replies are not implemented yet.
- Requires the Desktop plugin because it currently owns the board store and OpenCode event stream.

After updating the plugin server code, restart OpenCode Desktop so its authenticated Control API registers the session, model, prompt, permission, and event-stream routes. The Vite server restarts automatically when its config changes.

Build the static web assets with `npm run web:build`.
