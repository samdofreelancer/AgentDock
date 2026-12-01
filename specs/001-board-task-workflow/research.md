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
- Repository source currently has no GitHub PR polling client and does not
  model permission/decision requests as board data.

## Decisions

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
- **Open implementation check**: Repository source does not identify an
  existing GitHub API or credential integration. Step 1.1 must validate an
  approved host credential source and API access. If private-repository access
  is unavailable, surface that limitation and retain public PR support where
  possible.

### Permission and decision requests

- **Decision**: Treat requests as explicit structured events/actions only.
  Associate each pending request with its linked session and keep the task in
  Action Required until all are resolved.
- **Rationale**: The board currently has no structured request state, and
  text classification could create false blockers.
- **Alternatives considered**: Inferring requests from session language is
  explicitly out of scope.
- **Open implementation check**: Confirm whether the OpenCode plugin API
  exposes permission/decision request and resolution events. If it does not,
  implement the explicit user/agent operation required by REQ-018.

## Project Constraints

- No repository `constitution.md`, project topology, or formal architecture
  artifacts were found during planning.
- No additional dependency should be selected until the GitHub API and
  credential path are validated.
- OpenCode Desktop UI verification must avoid changing the user's existing
  board data.
