# Research: Board Task Workflow

**Date**: 2026-12-01
**Source**: Repository inspection and approved workflow design.

## Current Architecture

- The project is an OpenCode Desktop GUI plugin written in TypeScript/TSX with
  SolidJS, Effect Schema, Bun build scripts, and Node's `node:test` runner.
- The global board state is opened by `src/gui/kanban-storage.ts`. The GUI
  board and shortcut share the same store; the server does not hold a second
  durable task database.
- Agent tools are registered in `src/server.ts`, transported to the GUI using
  the RPC schema in `src/rpc.ts`, and applied in `src/gui/board-bridge.ts` /
  `src/board-tools.ts`.
- Session creation and linking are centralized in
  `src/gui/start-session.ts`. The current launcher deliberately does not move
  task status.
- Current default columns are Open, In progress, Review, and Done. Columns are
  dynamic; task status is a string and manual movement is supported.
- Tests use `node:test`; `bun run check` type-checks, builds, and runs tests.
  Desktop rendering and real host/RPC integration require a manual check.
- At the start of this implementation, repository source had no GitHub PR
  polling client and did not model permission/decision requests as board data.

## Decisions

### OpenCode human-request event surface (verified against `@opencode/plugin` 2.2.0 and `@opencode/schema` 2.2.0)

- **Permission events**: `permission.asked` includes session ID, permission ID, action, resources, optional message/metadata; `permission.replied` includes session ID, request ID and reply. These structured events create and resolve Permission requests.
- **Decision events**: the host exposes `form.created`, `form.replied`, and `form.cancelled` rather than a separate `question.*` event family. `form.created` includes `data.form.id`, session ID, title, and structured fields; reply/cancel events carry `data.id` and session ID and resolve the same Decision request.
- **Decision**: subscribe to these five host event types in the server plugin and forward them through the existing bridge queue to the GUI-owned board store. Keep explicit `request_add` / `request_resolve` agent-tool operations as a fallback. No session text classification is used.

### GitHub credential and API surface (verified on the development PC)

- **Credential source**: GitHub CLI (`gh`) is installed and authenticated; `gh auth status` reports the credential is held in the OS keyring with `repo` scope. The token itself is never read into board data, logs, or task metadata.
- **API boundary**: the server plugin invokes `gh api` for the PR and submitted reviews. The GUI calls this through a validated RPC method; public REST API fetch is the fallback when CLI access is unavailable. Private PR access requires GitHub CLI installed and authenticated in the OpenCode process environment.
- **Polling**: one-minute interval, 20-second request timeout, at most 100 submitted reviews per PR refresh, and same-cycle deduplication for tasks sharing a PR. API failures preserve the last successful snapshot and timestamp and expose the error.
- **Fingerprint**: only lifecycle-relevant PR fields (open/closed, draft, merged, and submitted review states) participate in the fingerprint. Title and `updated_at` are display metadata, not lifecycle changes; comment/title-only updates therefore cannot undo manual moves or Reopen.

### Board storage and migration

- **Decision**: Extend the existing global board schema and its normalization
  path; do not introduce a second store.
- **Rationale**: The GUI, header shortcut, and agent bridge already share this
  store, and the feature is a task workflow rather than a new data service.
- **Alternatives considered**: A separate server-side workflow database was
  rejected because it would split task state and break current Desktop-only
  behavior.

### GitHub integration

- **Decision**: Use bounded polling of explicitly linked PRs, with no hosted
  webhook receiver. Store PR identity and last-known state, not credentials.
- **Rationale**: This matches the approved design and can operate from a
  desktop plugin without requiring inbound network infrastructure.
- **Alternatives considered**: Webhooks require a reachable service; manual
  transitions cannot reliably complete a task on merge.
- **Validation result**: GitHub CLI is available and authenticated through the OS keyring on the development PC. The implementation uses `gh api` for private/public PRs and a public REST fallback; no token is copied into task data.

### Permission and decision requests

- **Decision**: Treat requests as explicit structured events/actions only.
  Associate each pending request with its linked session and keep an
  Action Required blocker active until all are resolved, without moving the
  task into a separate progress column.
- **Rationale**: The board currently has no structured request state, and
  text classification could create false blockers.
- **Alternatives considered**: Inferring requests from session language is
  explicitly out of scope.
- **Validation result**: `permission.asked` / `permission.replied` and `form.created` / `form.replied` / `form.cancelled` are present in the installed host event schema. Forms are the explicit Decision signal. The explicit agent-tool fallback remains for other request workflows.

## Project Constraints

- No repository `constitution.md`, project topology, or formal architecture
  artifacts were found during planning.
- No new npm dependency was required after validating the GitHub CLI and public
  REST fallback.
- OpenCode Desktop UI verification must avoid changing the user's existing
  board data.
