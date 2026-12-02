# Development

The plugin targets `@opencode/plugin` 2.2.0. See the [OpenCode V2 GUI plugin documentation](https://opencode.ai/v2/docs/build/plugins/gui) for the host APIs.

## Local setup

Build a local copy:

```sh
bun install
bun run build
```

To load it, add the local directory to `plugins` in your global `~/.config/opencode/opencode.jsonc` in place of the npm package:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/opencode-board"]
}
```

Local builds reload the plugin automatically. Use `bun run dev` to rebuild on changes.

## Testing

```sh
bun run check
```

This runs TypeScript checks, builds the GUI/server/RPC entries, and runs the board-model, Markdown/checklist, storage, tool, bridge-queue, and bundle-registration tests. A bundle integration test sends server tool calls through OpenCode's JSON-schema RPC validation and JSON serialization into the GUI's setup-owned store. Keep that transport boundary in the test: calling handlers directly misses non-JSON values such as explicitly present `undefined` fields. Desktop rendering, real RPC routing, and persistence still need a manual check in OpenCode Desktop.

When checking the UI, try adding a task and reloading, moving cards between columns, resizing details, and toggling a Markdown checkbox. The header count should follow task additions and deletions without a refresh.

## Source layout

The GUI entry point is `src/gui.tsx`; `src/server.ts` registers agent tools, and `src/rpc.ts` defines their Desktop transport. `src/bridge-queue.ts` holds short-lived requests shared across server location instances. `src/board-tools.ts` defines tool inputs and task operations. Most UI code is under `src/gui/`:

| File | Purpose |
| --- | --- |
| `window.tsx` | Registers the board, commands, and header shortcut. |
| `kanban.tsx` | Board, filters, editors, and drag interactions. |
| `kanban-model.ts` | Schemas and task/column helpers. |
| `kanban-storage.ts` | Global board storage. |
| `board-bridge.ts` | Claims tool requests from connected servers and applies them to the shared store. |
| `task-detail.tsx` | Task details and session actions. |
| `start-session.ts` | Creates a session, links it, and sends the task prompt. |
| `github-pr-sync.ts` | Polls linked GitHub PRs every 60 seconds and applies guarded workflow transitions. |
| `github-api.ts` | Reads PR/review data through the authenticated GitHub CLI without persisting credentials. |
| `task-projects.ts` | Resolves project choices from open sessions. |
| `task-markdown.ts` | Description excerpts and checklist parsing. |
| `task-markdown-view.tsx` | Interactive checkboxes in rendered Markdown. |
| `task-markdown-checkboxes.ts` | Maps rendered checkboxes to Markdown markers. |
| `board-shortcut.tsx` | Header action and live task count. |
| `new-task-dialog.tsx` | Header task-creation modal and optional captured-session link. |
| `task-editor.tsx` | Shared task form used by both the modal and board detail panes. |
| `resizable-detail.tsx` | Task-pane resizing. |
| `kanban.css` | Scoped styles using OpenCode theme tokens. |

The board, header shortcut, and session actions share one store opened during plugin setup. Keep that shared handle when adding new views so counts and task changes stay in sync.

The bridge polls connected servers every 500 ms while storage is ready. The first active window handles requests until its heartbeat expires. Requests are claimed once and are not redelivered after cancellation or timeout. No durable task data is stored on the server.

The setup-owned `settings-v1` store holds global GUI preferences, separate from the task store. `settings.tsx` provides the native settings page. Heartbeats mirror `toolsEnabled` to the server, where `tool-settings.ts` persists `tools-enabled` and refreshes each location's tool registry when it changes. Executors also check the flag so previously captured tool snapshots cannot bypass disabling.

### Board task workflow (Spec 001)

The default workflow has five progress columns: **Open → In progress → Review → Waiting Merge → Done**. Action Required is a blocker overlay, not a progress column. Existing custom columns are retained and missing built-in columns are added idempotently. Migration removes the legacy built-in Action Required column and maps its tasks to In progress while retaining their request records/history; other task statuses and custom columns remain unchanged. Only the Start Session path may move Open to In progress.

OpenCode emits structured `permission.asked` / `permission.replied` events and `form.created` / `form.replied` / `form.cancelled` events. AgentDock records permission events as Permission requests and forms as Decision requests, associated with the originating session. It does not classify session text. Pending requests add an Action Required badge/count while preserving the task's progress column; multiple requests keep the blocker active until all are resolved. Host-originated requests provide an Open session to respond action; they resolve only when OpenCode emits the native reply/cancel event. If a request signal is not available to the host, agents can use `agentdock_request_add` and `agentdock_request_resolve` explicitly; these manual fallback requests can be marked resolved from the task detail pane.

The Board toolbar's **Action Required** inbox shows the total unresolved request count and lists each pending Permission/Decision request grouped under its task. Selecting an item opens that task's details and scrolls to the selected request; the response action remains governed by the request source (native OpenCode response for host requests, explicit resolution for manual fallback requests). The inbox updates from the same shared board store as task cards and details.

Each task supports one primary HTTPS GitHub PR URL. The Desktop plugin reads PR and submitted-review data using `gh api`, which reuses the user's GitHub CLI authentication/keyring; public REST API polling is the fallback when CLI access is unavailable. Credentials are never copied into board data. Polling is bounded to one refresh per minute and reads at most 100 submitted reviews per refresh. Install GitHub CLI and run `gh auth login` for private-repository access. The UI retains the last successful snapshot and sync timestamp when a refresh fails, and displays the error.

Lifecycle transitions use the latest submitted review per reviewer. A ready (non-draft) PR moves In progress to Review; a draft alone does not move a task into Review; any latest CHANGES_REQUESTED review moves Review/Waiting Merge back to In progress; an approval with no outstanding latest CHANGES_REQUESTED review moves Review to Waiting Merge; only a merged PR moves a task to Done. A closed, unmerged PR is shown as such and leaves the task in its current state. Unchanged lifecycle fingerprints are no-ops, so manual movement and Reopen are not undone by routine polling. Reopening a Done task retains its description, request history, session links, and PR association.

The standalone MCP server exposes `agentdock_link_pr`, `agentdock_unlink_pr`, `agentdock_reopen_task`, `agentdock_request_add`, and `agentdock_request_resolve` in addition to the existing task tools. `request_add` requires a session already linked to the task. Host-generated request events use the internal bridge operation and are not exposed as an agent tool.

### AgentDock Control MCP

AgentDock exposes a local authenticated Control API from the OpenCode plugin process and a stdio MCP server for MCP-capable desktop clients. The API does not maintain a second task database: every operation is queued through `BoardBridge` and applied by the connected Desktop GUI to the existing global board store.

On plugin startup, the Control API listens only on `127.0.0.1:43127`. A 256-bit bearer token is created at `%APPDATA%\AgentDock\control-token` (or `~/.config/AgentDock/control-token` when `APPDATA` is unavailable). Keep this file private. The MCP stdio process reads the same token automatically. Override the endpoint with `AGENTDOCK_CONTROL_URL`, the token with `AGENTDOCK_CONTROL_TOKEN`, or the port with `AGENTDOCK_CONTROL_PORT`.

Read operations (`agentdock_list_tasks`, `agentdock_get_task`, `agentdock_wait_task`) are enabled by default. Mutations require `AGENTDOCK_CONTROL_ALLOW_WRITES=true` in the OpenCode Desktop process environment. Task deletion has a separate opt-in, `AGENTDOCK_CONTROL_ALLOW_DELETE=true`, and remains disabled otherwise. The native AgentDock tool toggle in Desktop Settings also applies. The MCP surface includes create, update, move, link-session, start-task, wait, and remove; removing a task never stops or deletes its linked OpenCode sessions. `agentdock_start_task` creates a session using the currently open OpenCode conversation's model, links it, sends the task instructions, and only then moves an Open task to In progress. The task's assigned project overrides the active conversation's directory/server.

Configure an MCP-capable local client with this stdio server:

```json
{
  "mcp": {
    "agentdock": {
      "type": "local",
      "command": ["node", "C:/Users/ADMIN/Documents/working/AgentDock/scripts/agentdock-mcp.mjs"],
      "enabled": true
    }
  }
}
```

Run `npm run mcp:agentdock` to start it manually. The MCP server uses stdio; do not launch it in a terminal as a long-running background service unless the MCP client is attached to its stdin/stdout. It writes protocol traffic only to stdout.

For a one-shot local smoke test or a client without MCP discovery, use `npm run mcp:call -- agentdock_list_tasks '{}'`. The same helper can call any registered tool, for example `npm run mcp:call -- agentdock_get_task '{"task_id":"..."}'`.

Wait requests run concurrently with the bridge's regular request loop, so a long wait doesn't block mutations or heartbeats. Cancellation is forwarded to Desktop on the next bridge poll, where it aborts native session wait/context requests. `board-wait.ts` reads idle outcomes without treating every idle session as successful.

`card-motion.ts` measures rendered cards by task ID and animates inert visual copies on a board-level layer. This lets cards travel across column clipping boundaries even when Solid remounts them. Real sortable nodes are never reparented or transformed by this animation. Flights are cancelled on scrolling, resizing, dragging, reduced-motion changes, and unmount. Geometry tests use a fake DOM; actual Desktop animation still needs a visual check.

`bun run build:server` rebuilds the server and RPC entries. `bun run dev` builds those entries once and then watches the GUI; run `build:server` again after server-only edits.

For a manual tool check, keep Desktop connected, ask an agent to list the board, create a task, reorder it within Open, edit a Markdown checkbox, and link the conversation. Verify that `board_move` rejects Open ? In progress. Then test `board_start_session`: it creates and links a session, sends the title/description, and moves the task to In progress only after the prompt is accepted. It does not open a tab by default; `open: true` opens a background tab. It uses the task's project, or the calling session's directory when unassigned. Confirm the board and header update, then reload and confirm the task survives. Close Desktop and confirm tools report that it is unavailable rather than creating a separate board.

For publishing, see [Releasing](releasing.md).

### Desktop UI smoke test (Computer Use MCP)

OpenCode Desktop is an Electron app and AgentDock is rendered inside its GUI plugin host. The default desktop smoke test uses the Computer Use MCP executable installed by the VS Code Agent Host. It communicates over local stdio and uses the native accessibility tree; it does not require CDP, a debug port, or restarting OpenCode Desktop.

1. Ensure VS Code's Computer Use extension is installed and its Agent Host package exists under `%APPDATA%\Code\agent-host\computer-use-plugin`.
2. Keep OpenCode Desktop running and open the AgentDock Board tab.
3. From the AgentDock directory, run `npm run desktop:inspect` for a connectivity/window/accessibility check.
4. Run `npm run desktop:test` to assert that the Board, New task, New column, the Action Required inbox entry point, and Waiting Merge are visible, and that Action Required is not a progress column.

The test discovers the newest installed `computer-use-mcp.exe` automatically. Set `OPENCODE_COMPUTER_USE_MCP` to override its path, or `COMPUTER_USE_TIMEOUT_MS` to change the per-request timeout. It never closes, launches, or foregrounds the user's OpenCode window. The current test is a read-only smoke check; add interactions only with explicit test fixtures and cleanup so user data is not changed.

### Optional renderer inspection (Playwright + CDP)

The older Playwright/CDP diagnostic remains available as `npm run desktop:inspect:cdp`. OpenCode Stable 2.4.3 does not expose the remote-debugging endpoint used by that script, so it is not the default test path. `scripts/start-opencode-cdp.ps1` is retained only for builds that support CDP.
