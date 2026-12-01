# Implementation Plan: Board Task Workflow

**Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

## Summary

Extend the OpenCode Desktop Kanban board with an explicit task lifecycle,
tracked Permission/Decision blockers, and GitHub pull-request polling. Preserve
the current global board store, custom columns, task ordering, and existing
session links while adding schema-safe workflow data and guarded automatic
transitions. Action Required is a blocker overlay, not a workflow column. The
plan follows four independently testable user stories from
[spec.md](./spec.md).

## Technical Context

**Language/Version**: TypeScript, ESM; Bun build/runtime scripts and Node.js
test runner.
**Primary Dependencies**: `@opencode/plugin` 2.2.0, SolidJS, Effect Schema,
`@dnd-kit/*`, GitHub CLI (`gh`) for authenticated API access, and the public
GitHub REST API as a fallback.
**Storage**: OpenCode GUI global storage, currently `kanban-v2`, extended with
optional workflow metadata; no separate server-side task store.
**Testing**: `node:test` through `bun run check`; focused model/storage/tool
tests plus Desktop manual validation.
**Target Platform**: OpenCode Desktop GUI plugin and its connected server-side
tool integration.
**Performance Goals**: Poll linked PRs on a bounded interval without polling
on render; avoid needless updates and stay within GitHub API limits.
**Constraints**:

- Keep the shared board store as the source of truth and the existing
  server-to-GUI RPC bridge as the tool transport.
- No hosted webhook receiver, new task database, or credentials in task data.
- Only explicit permission/decision signals may create Action Required items.
- Existing tasks retain their current status during schema migration except
  for legacy tasks in the built-in Action Required column, which migrate to
  In progress while keeping request records and history.
- Use an existing authenticated credential source if available; support
  publicly readable PRs where possible and report private-PR access failures.
- No repository constitution, project topology, or formal architecture
  artifacts were found. This plan uses the approved workflow design and the
  existing source layout; it does not introduce architecture artifacts.

## Constitution Check

No `constitution.md` exists in the repository. The plan therefore applies the
following project constraints from the approved design and existing
development guidance:

| Principle | Result | Evidence |
|---|---|---|
| Preserve existing user data and current behavior | PASS | Schema migration keeps task status, ordering, custom columns, metadata, and session links. |
| Keep board state in the shared GUI store | PASS | Extend `kanban-storage.ts`; do not create a second task store. |
| Keep errors visible and the board usable offline | PASS | Retain last successful PR state and expose sync failures. |
| Validate changes using project tooling | PASS | Focused `node:test` coverage followed by `bun run check` and Desktop smoke validation. |

## Applied Guidelines

No matching `skills/guidelines/` directory or project-specific migration
guidelines were found. Follow existing patterns in `docs/development.md`:
Effect Schema for persisted structures, immutable pure helpers in
`kanban-model.ts`, schema/tool validation at RPC boundaries, and
`node:test` coverage.

## Implementation Steps

### Phase 1: Feasibility and integration discovery

#### Step 1.1: Confirm OpenCode and GitHub integration surfaces
- **Requirements**: REQ-017, REQ-018
- **Design inputs**: Approved workflow design; `src/gui/window.tsx`,
  `src/gui/board-bridge.ts`, `src/rpc.ts`, `src/server.ts`.
- **Description**: Verify which OpenCode events expose pending permission and
  decision requests and their resolutions; verify an approved GitHub
  credential/API path for polling public and private PRs. Record the chosen
  event/API boundaries in `research.md`. If no explicit event exists, use the
  explicit user/agent action required by REQ-018. Do not invent a credential
  store or infer requests from session prose.

### Phase 2: Foundational workflow model and migration

#### Step 2.1: Extend persisted task and default workflow schemas
- **Requirements**: REQ-001, REQ-004, REQ-007, REQ-014, REQ-016
- **Design inputs**: `src/gui/kanban-model.ts`,
  `src/gui/kanban-storage.ts`, `tests/kanban.test.mjs`,
  `tests/kanban-storage.test.mjs`.
- **Description**: Define stable progress-column IDs and optional task fields
  for primary PR reference, PR sync snapshot/error metadata, pending human
  requests, and transition provenance needed to prevent stale polling from
  undoing manual moves. Extend Effect schemas compatibly. The default progress
  columns are Open, In progress, Review, Waiting Merge, and Done; do not add an
  Action Required column. Keep legacy board normalization idempotent and
  migrate legacy Action Required tasks to In progress while retaining their
  requests/history. Preserve all other task statuses, custom columns, order,
  and metadata.

#### Step 2.2: Add pure workflow and PR transition helpers
- **Requirements**: REQ-003, REQ-005, REQ-006, REQ-009, REQ-010, REQ-011,
  REQ-012, REQ-013, REQ-015
- **Design inputs**: `src/gui/kanban-model.ts`, approved transition rules in
  `spec.md`.
- **Description**: Implement and unit-test deterministic helpers for adding
  and resolving per-session Permission/Decision blocker requests without
  replacing the task's progress status; draft/ready,
  latest-review-per-reviewer, merged/closed PR states; manual-move precedence;
  and reopening. Treat unchanged PR snapshots as no-op transitions. Keep
  closed-without-merge distinct from merged.

### Phase 3: User Story 1 - Start work from an Open task (Priority: P1)

#### Step 3.1: Move tasks after a successful board-started session
- **Requirements**: REQ-002
- **Design inputs**: `src/gui/start-session.ts`,
  `src/gui/task-detail.tsx`, `src/gui/board-bridge.ts`,
  `tests/board-tools.test.mjs`.
- **Description**: Update the shared session launch path so only a task that
  was Open moves to In progress, and only after the new session is linked.
  Leave other/custom states unchanged. Ensure launch/link/prompt errors remain
  visible and do not produce a success-shaped task transition.

### Phase 4: User Story 2 - See and resolve a human action request (Priority: P1)

#### Step 4.1: Record explicit requests and resolutions
- **Requirements**: REQ-003, REQ-004, REQ-005, REQ-006, REQ-018
- **Design inputs**: Feasibility result in `research.md`; `src/board-tools.ts`,
  `src/server.ts`, `src/gui/board-bridge.ts`, `src/rpc.ts`,
  `src/gui/kanban-model.ts`.
- **Description**: Connect supported OpenCode request/resolution signals to
  task request records. If host events are unavailable, add explicit
  user/agent operations through existing tool/RPC validation instead. Support
  multiple requests across linked sessions and expose an Action Required
  blocker while any remain pending, without changing the task's progress
  column. Never classify arbitrary session text.

#### Step 4.2: Expose Action Required requests in board UI and tools
- **Requirements**: REQ-001, REQ-003, REQ-004, REQ-005, REQ-006
- **Design inputs**: `src/gui/kanban.tsx`, `src/gui/task-detail.tsx`,
  `src/gui/task-editor.tsx`, `src/gui/kanban.css`, `src/board-tools.ts`.
- **Description**: Show the pending-request badge/count on affected task
  cards and request type, session, and response context in task details;
  provide the explicit response/resolution action supported by Step 4.1.
  Also expose a dedicated Action Required inbox with the total unresolved
  count, requests grouped by task/session, and navigation to the selected
  task and request detail.
  Clearing the last request removes the blocker without changing the task's
  current progress column. Do not create a dedicated Action Required column.

### Phase 8: Action Required blocker follow-up

#### Step 8.1: Replace the legacy Action Required column with a blocker overlay
- **Requirements**: REQ-001, REQ-003, REQ-005, REQ-006, REQ-016
- **Design inputs**: Approved workflow design; `src/gui/kanban-model.ts`,
  `src/gui/kanban-storage.ts`, `src/gui/kanban.tsx`,
  `tests/kanban.test.mjs`, `tests/kanban-storage.test.mjs`.
- **Description**: Remove the built-in Action Required progress column.
  Migrate tasks with that legacy status to In progress while retaining their
  request records and history; show unresolved requests as a blocker badge.
  Adding a request and resolving the final request must preserve the task's
  current progress column. Keep all other built-in/custom columns and task
  order intact. Add a focused follow-up verification because the baseline
  implementation added Action Required as a column.

### Phase 5: User Story 3 - Follow a task through GitHub PR review and merge (Priority: P1)

#### Step 5.1: Link a primary GitHub PR to a task
- **Requirements**: REQ-007, REQ-017
- **Design inputs**: `src/gui/kanban-model.ts`, `src/gui/task-detail.tsx`,
  `src/gui/task-editor.tsx`, `src/board-tools.ts`, integration decision in
  `research.md`.
- **Description**: Add validated explicit PR link/unlink support to task
  details and agent tools. Parse and validate supported GitHub PR URLs into
  stable repository/PR identity. Keep credentials outside task data and use
  only the approved existing credential source identified in Step 1.1.

#### Step 5.2: Poll GitHub and apply idempotent lifecycle transitions
- **Requirements**: REQ-008, REQ-009, REQ-010, REQ-011, REQ-012, REQ-013
- **Design inputs**: `src/gui/window.tsx`, `src/gui/kanban-storage.ts`,
  `src/gui/kanban-model.ts`, Step 1.1 integration decisions.
- **Description**: Add a bounded, cancellable PR polling service scoped to
  linked tasks. Use latest submitted review per reviewer; active
  `CHANGES_REQUESTED` takes precedence; only a ready PR enters Review, a
  qualifying approval enters Waiting Merge, and only a merged PR enters Done.
  Apply changes only for relevant new PR state, make repeated responses
  idempotent, avoid polling every render, and ensure manual movement is not
  undone by an unchanged snapshot.

#### Step 5.3: Display PR state, freshness, and sync errors
- **Requirements**: REQ-007, REQ-014, REQ-017
- **Design inputs**: `src/gui/task-detail.tsx`, `src/gui/kanban.tsx`,
  `src/gui/kanban.css`, `src/gui/kanban-model.ts`.
- **Description**: Show the PR link, draft/ready/review/merged or closed
  unmerged state, last successful sync time, and current sync error/staleness.
  Preserve the last successful snapshot on fetch/auth/rate-limit failures and
  allow manual board use while GitHub is unavailable.

### Phase 6: User Story 4 - Reopen a completed task (Priority: P2)

#### Step 6.1: Preserve manual reopen across unchanged merged polls
- **Requirements**: REQ-013, REQ-015
- **Design inputs**: `src/gui/kanban.tsx`, `src/gui/task-detail.tsx`,
  `src/gui/kanban-model.ts`, `tests/kanban.test.mjs`.
- **Description**: Provide a clear Done-to-Open reopen action. Preserve task
  history, links, and PR state. Ensure a poll with the same merged PR snapshot
  does not immediately move a manually reopened task back to Done.

### Phase 7: Verification and documentation

#### Step 7.1: Cover workflow behavior and compatibility
- **Requirements**: REQ-001 through REQ-018
- **Design inputs**: All preceding implementation steps; existing test
  conventions in `tests/*.test.mjs`.
- **Description**: Add focused tests for schema round-trip/migration,
  transitions, multiple pending requests, reviewer aggregation, stale/manual
  move handling, polling failures, session-start failure, and reopen. Validate
  JSON/RPC serialization where agent tools cross the existing bridge. Run
  `bun run check`, then update `docs/development.md` with the new workflow and
  perform a Desktop smoke check without altering unrelated user board data.

## Project Structure

```text
src/
  board-tools.ts                 # validated agent operations and PR/request fields
  gui/
    board-bridge.ts              # request signals and shared-store operations
    kanban-model.ts              # schemas, migrations, pure workflow helpers
    kanban-storage.ts            # compatible global-store migration
    kanban.tsx                   # progress columns and blocker/card state
    task-detail.tsx              # PR/request/reopen controls and status
    task-editor.tsx              # explicit PR association
    start-session.ts             # successful session-start transition
    github-pr-sync.ts            # bounded PR polling (new; exact API from research)
tests/
  kanban.test.mjs                # pure workflow transitions
  kanban-storage.test.mjs        # backwards-compatible migration
  board-tools.test.mjs           # validation and agent operations
  github-pr-sync.test.mjs        # polling, errors, idempotency (new)
specs/001-board-task-workflow/
  spec.md
  plan.md
  tasks.md
  research.md
  checkpoints/
    spec-to-plan.yaml
    plan-to-tasks.yaml
```

## Testing Strategy

- **appType**: Desktop plugin with SolidJS GUI, server-side agent tools, and
  GUI/server RPC; no standalone backend service.
- **Critical user journeys**:
  1. Start an Open task and verify successful linking moves it to In progress;
     failed starts do not change status.
  2. Raise Permission and Decision requests from one or more linked sessions;
     verify Action Required blockers remain until every request is resolved,
     without moving tasks between progress columns.
  3. Link a PR and exercise draft, ready, latest per-reviewer reviews, new
     change requests, merge, unmerged close, poll failures, and stale snapshots.
  4. Reopen a Done task while preserving its task/session/PR data.
  5. Load a legacy board with custom columns and verify migration preserves
     statuses, ordering, and metadata.
- **Primary validation stack**: Effect Schema encode/decode tests, pure
  `node:test` transition tests, bridge/tool serialization tests, `bun run check`,
  and OpenCode Desktop smoke tests.
- **Fallback matrix**:
  - `github-tier`: deterministic mocked GitHub responses → public read-only
    PR polling if credentials/network are unavailable. Gap: private-repository
    authorization cannot be verified in the mock/public fallback.
  - `desktop-tier`: focused unit/RPC tests → `npm run desktop:test` with
    OpenCode Desktop running. Gap: unit tests do not verify native host event
    delivery or visual board rendering.
- **Environment requirements**: Bun, Node.js, installed dependencies,
  OpenCode Desktop for the final GUI check, and a GitHub credential only for
  private-PR integration verification.
- **Desktop verification**: After restarting OpenCode Desktop, `npm run
  desktop:test` passed against the live `test · OpenCode` window. The smoke
  verified the Board toolbar, Waiting Merge column, and absence of a dedicated
  Action Required column. The accessibility query now traverses the full review
  panel subtree (`max_depth: 40`, `max_children: 1000`) so the last workflow
  columns are not truncated and reported as false negatives.
- **Test data strategy**: Use isolated in-memory board stores, deterministic
  fake PR responses and clocks, unique task/session IDs, and no mutations to
  the user's existing Desktop board during smoke checks.
- **Acceptance criteria**: Every REQ has a mapped test/evidence target;
  `bun run check` passes; Desktop smoke confirms the feature is present and
  migrations preserve existing board data except the documented legacy
  Action Required-to-In progress mapping; no Action Required progress column
  is present; GitHub failures remain visible and non-destructive.
- **Validation review expectations**: Confirm no token is persisted, polling
  is bounded/cancellable, duplicate snapshots are no-ops, all transitions use
  current task state, and legacy/custom columns remain intact.

## Complexity Tracking

No constitution violations are identified. The polling integration adds a
small service because GitHub state must be synchronized without a hosted
receiver; a manual-only workflow would not meet the approved automatic
Waiting Merge-to-Done behavior.

## Tasks

### Phase 1: Feasibility and integration discovery

- [x] T001 [Plan:1.1] Verify available OpenCode permission/decision request and resolution events; record explicit-action fallback in `specs/001-board-task-workflow/research.md`.
- [x] T002 [Plan:1.1] Identify an approved GitHub API/credential source for public and private PR polling; document limits and fallback in `specs/001-board-task-workflow/research.md`.

### Phase 2: Foundational workflow model and migration

- [x] T003 [Plan:2.1] Extend `src/gui/kanban-model.ts` with stable workflow columns and optional PR, request, sync, and transition metadata schemas.
- [x] T004 [Plan:2.1] Update `src/gui/kanban-storage.ts` to add missing workflow columns idempotently without changing existing task statuses, order, custom columns, or links.
- [x] T005 [P] [Plan:2.1] Add schema round-trip and legacy/custom-column preservation tests in `tests/kanban.test.mjs` and `tests/kanban-storage.test.mjs`.
- [x] T006 [Plan:2.2] Implement pure request-state and PR-state transition helpers in `src/gui/kanban-model.ts`, including latest-per-reviewer aggregation and unchanged-snapshot no-ops.
- [x] T007 [Plan:2.2] Add deterministic transition tests for request aggregation, draft/ready, approval/change requests, merge/close, manual moves, and reopen in `tests/kanban.test.mjs`.

### Phase 3: User Story 1 - Start work from an Open task (Priority: P1)

- [x] T008 [US1] [Plan:3.1] Update `src/gui/start-session.ts` to move only Open tasks to In progress after session linking succeeds.
- [x] T009 [P] [US1] [Plan:3.1] Add successful-link and failed-start transition coverage in `tests/plugin.test.mjs`.

### Phase 4: User Story 2 - See and resolve a human action request (Priority: P1)

- [x] T010 [US2] [Plan:4.1] Implement explicit request creation/resolution operations and validation in `src/board-tools.ts`; never classify ordinary session text.
- [x] T011 [US2] [Plan:4.1] Wire supported host request events or the explicit-action fallback through `src/gui/board-bridge.ts`, `src/rpc.ts`, and `src/server.ts`.
- [x] T012 [US2] [Plan:4.2] Render pending request type/context and response controls in `src/gui/task-detail.tsx` and `src/gui/kanban.tsx`.
- [x] T013 [US2] [Plan:4.2] Style Action Required cards and pending request indicators in `src/gui/kanban.css`.
- [x] T014 [US2] [Plan:4.1,4.2] Test multiple linked-session requests, partial resolution, full resolution, explicit operations, and JSON/RPC validation in `tests/board-tools.test.mjs` and `tests/plugin.test.mjs`.

### Phase 5: User Story 3 - Follow a task through GitHub PR review and merge (Priority: P1)

- [x] T015 [US3] [Plan:5.1] Add a validated primary GitHub PR reference and link/unlink operation to `src/gui/kanban-model.ts` and `src/board-tools.ts`.
- [x] T016 [US3] [Plan:5.1] Add explicit PR association and unlink controls to `src/gui/task-detail.tsx` and `src/gui/task-editor.tsx`.
- [x] T017 [US3] [Plan:5.2] Implement bounded, cancellable GitHub PR polling and credential handling in `src/gui/github-pr-sync.ts` using the Step 1.1 research decision.
- [x] T018 [US3] [Plan:5.2] Start/stop polling with board lifecycle and apply guarded transitions through `src/gui/window.tsx` and `src/gui/kanban-storage.ts`.
- [x] T019 [US3] [Plan:5.3] Show linked PR state, last successful sync, stale status, and actionable sync errors in `src/gui/task-detail.tsx`, `src/gui/kanban.tsx`, and `src/gui/kanban.css`.
- [x] T020 [P] [US3] [Plan:5.2] Add mocked polling tests for draft/ready, review aggregation, changes requested, approval, merged/unmerged closed, stale snapshots, and failures in `tests/github-pr-sync.test.mjs`.
- [x] T021 [US3] [Plan:5.1,5.3] Test PR URL validation, link/unlink serialization, and credential exclusion from task records in `tests/board-tools.test.mjs` and `tests/kanban.test.mjs`.

### Phase 6: User Story 4 - Reopen a completed task (Priority: P2)

- [x] T022 [US4] [Plan:6.1] Add an explicit Done-to-Open reopen action in `src/gui/task-detail.tsx` and preserve task/session/PR history.
- [x] T023 [US4] [Plan:6.1] Test reopen and unchanged-merged-poll behavior in `tests/kanban.test.mjs` and `tests/github-pr-sync.test.mjs`.

### Phase 7: Verification and documentation

- [x] T024 [Plan:7.1] Run focused test files and `bun run check`; fix only failures introduced by the workflow implementation.
- [x] T025 [P] [Plan:7.1] Update `docs/development.md` with workflow columns, PR polling behavior, explicit request fallback, and validation steps.
- [x] T026 [Plan:7.1] Perform a read-only OpenCode Desktop smoke check of the new workflow UI and verify existing board data remains intact.

### Phase 8: Action Required blocker follow-up

- [x] T027 [Plan:8.1] Update `src/gui/kanban-model.ts` and `src/gui/kanban-storage.ts` to remove the built-in Action Required column and migrate legacy Action Required task statuses to In progress while preserving requests, history, task order, and all other/custom columns.
- [x] T028 [Plan:8.1] Update request add/resolve transitions in `src/gui/kanban-model.ts` so requests set/clear a blocker without changing the task's progress status; test requests on In progress, Review, and Waiting Merge tasks in `tests/kanban.test.mjs`.
- [x] T029 [Plan:8.1] Replace the dedicated Action Required column presentation with a pending-request badge/count on affected cards and verify the inbox-independent board summary in `src/gui/kanban.tsx`, `src/gui/kanban.css`, and focused tests.

### Phase 9: Complete the Action Required inbox omitted from the original task breakdown

- [x] T030 [Plan:4.2] Add a tested inbox projection that groups unresolved Permission/Decision requests by task and orders requests newest first.
- [x] T031 [Plan:4.2] Add the Board Action Required inbox entry point, unresolved-request total, task/session-grouped request list, empty state, and navigation from a request to its task and focused request detail.
- [x] T032 [Plan:7.1] Extend Desktop smoke assertions for the Action Required inbox entry point; run full automated tests, typecheck, production builds, and Desktop smoke.

## Requirement Mapping

| REQ ID | Description | Plan Items | Implementation Evidence |
|--------|-------------|------------|------------------------|
| REQ-001 | Five progress columns; Action Required is a blocker overlay | 2.1, 4.2, 8.1 | `src/gui/kanban-model.ts`, `src/gui/kanban-storage.ts`, `src/gui/kanban.tsx` |
| REQ-002 | Start session moves Open task only after linking | 3.1 | `src/gui/start-session.ts`, `tests/start-session.test.mjs` |
| REQ-003 | Explicit human request signals create blockers without changing progress | 2.2, 4.1, 4.2, 8.1 | `src/gui/kanban-model.ts`, `src/board-tools.ts`, `src/gui/board-bridge.ts` |
| REQ-004 | Typed Permission/Decision request context | 2.1, 4.1, 4.2 | `src/gui/kanban-model.ts`, `src/gui/task-detail.tsx` |
| REQ-005 | Keep blocker active without changing task progress until all requests resolve | 2.2, 4.1, 4.2, 8.1 | `src/gui/kanban-model.ts`, `tests/kanban.test.mjs` |
| REQ-006 | Clear blocker after full resolution while preserving task progress | 2.2, 4.1, 8.1 | `src/gui/kanban-model.ts`, `src/board-tools.ts` |
| REQ-007 | One primary explicit PR reference visible in details | 2.1, 5.1, 5.3 | `src/gui/kanban-model.ts`, `src/gui/task-detail.tsx`, `src/board-tools.ts` |
| REQ-008 | Periodic GitHub PR polling without hosted webhooks | 5.2 | `src/gui/github-pr-sync.ts`, `tests/github-pr-sync.test.mjs` |
| REQ-009 | Draft does not enter Review; ready PR does | 2.2, 5.2 | `src/gui/kanban-model.ts`, `src/gui/github-pr-sync.ts` |
| REQ-010 | Latest per-reviewer review aggregation | 2.2, 5.2 | `src/gui/kanban-model.ts`, `tests/kanban.test.mjs` |
| REQ-011 | Approval with no outstanding change request enters Waiting Merge | 2.2, 5.2 | `src/gui/kanban-model.ts`, `src/gui/github-pr-sync.ts` |
| REQ-012 | Only merged PR moves task to Done | 2.2, 5.2 | `src/gui/kanban-model.ts`, `tests/github-pr-sync.test.mjs` |
| REQ-013 | Unchanged polling does not undo manual moves | 2.2, 5.2, 6.1 | `src/gui/kanban-model.ts`, `src/gui/github-pr-sync.ts` |
| REQ-014 | Sync freshness, errors, and last-known state | 2.1, 5.3 | `src/gui/kanban-model.ts`, `src/gui/task-detail.tsx` |
| REQ-015 | Reopen Done to Open and retain linked data | 2.2, 6.1 | `src/gui/task-detail.tsx`, `src/gui/kanban-model.ts` |
| REQ-016 | Compatible migration, including legacy Action Required-to-In progress mapping | 2.1, 8.1 | `src/gui/kanban-storage.ts`, `tests/kanban-storage.test.mjs` |
| REQ-017 | No credentials in task data; authenticated access where available | 1.1, 5.1, 5.3 | `specs/001-board-task-workflow/research.md`, `src/gui/github-pr-sync.ts` |
| REQ-018 | Explicit fallback if host request signals are unavailable | 1.1, 4.1 | `specs/001-board-task-workflow/research.md`, `src/board-tools.ts`, `src/gui/board-bridge.ts` |
