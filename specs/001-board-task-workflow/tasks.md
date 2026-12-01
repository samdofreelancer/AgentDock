# Tasks: Board Task Workflow

> Source: [spec.md](./spec.md) and [plan.md](./plan.md). This is the
> execution checklist; the plan also embeds the breakdown alongside its phases.

**Tests**: Included for schema compatibility, lifecycle transitions, GitHub
polling, RPC validation, and session-start behavior because these are needed to
verify the specified acceptance scenarios.

## Phase 1: Feasibility and integration discovery

- [x] T001 [Plan:1.1] Verify available OpenCode permission/decision request and resolution events; record explicit-action fallback in `specs/001-board-task-workflow/research.md`.
- [x] T002 [Plan:1.1] Identify an approved GitHub API/credential source for public and private PR polling; document limits and fallback in `specs/001-board-task-workflow/research.md`.

## Phase 2: Foundational workflow model and migration

- [x] T003 [Plan:2.1] Extend `src/gui/kanban-model.ts` with stable workflow columns and optional PR, request, sync, and transition metadata schemas.
- [x] T004 [Plan:2.1] Update `src/gui/kanban-storage.ts` to add missing workflow columns idempotently without changing existing task statuses, order, custom columns, or links.
- [x] T005 [P] [Plan:2.1] Add schema round-trip and legacy/custom-column preservation tests in `tests/kanban.test.mjs` and `tests/kanban-storage.test.mjs`.
- [x] T006 [Plan:2.2] Implement pure request-state and PR-state transition helpers in `src/gui/kanban-model.ts`, including latest-per-reviewer aggregation and unchanged-snapshot no-ops.
- [x] T007 [Plan:2.2] Add deterministic transition tests for request aggregation, draft/ready, approval/change requests, merge/close, manual moves, and reopen in `tests/kanban.test.mjs`.

## Phase 3: User Story 1 - Start work from an Open task (Priority: P1)

- [x] T008 [US1] [Plan:3.1] Update `src/gui/start-session.ts` to move only Open tasks to In progress after session linking succeeds.
- [x] T009 [P] [US1] [Plan:3.1] Add successful-link and failed-start transition coverage in `tests/plugin.test.mjs`.

## Phase 4: User Story 2 - See and resolve a human action request (Priority: P1)

- [x] T010 [US2] [Plan:4.1] Implement explicit request creation/resolution operations and validation in `src/board-tools.ts`; never classify ordinary session text.
- [x] T011 [US2] [Plan:4.1] Wire supported host request events or the explicit-action fallback through `src/gui/board-bridge.ts`, `src/rpc.ts`, and `src/server.ts`.
- [x] T012 [US2] [Plan:4.2] Render pending request type/context and response controls in `src/gui/task-detail.tsx` and `src/gui/kanban.tsx`.
- [x] T013 [US2] [Plan:4.2] Style Action Required cards and pending request indicators in `src/gui/kanban.css`.
- [x] T014 [US2] [Plan:4.1,4.2] Test multiple linked-session requests, partial resolution, full resolution, explicit operations, and JSON/RPC validation in `tests/board-tools.test.mjs` and `tests/plugin.test.mjs`.

## Phase 5: User Story 3 - Follow a task through GitHub PR review and merge (Priority: P1)

- [x] T015 [US3] [Plan:5.1] Add a validated primary GitHub PR reference and link/unlink operation to `src/gui/kanban-model.ts` and `src/board-tools.ts`.
- [x] T016 [US3] [Plan:5.1] Add explicit PR association and unlink controls to `src/gui/task-detail.tsx` and `src/gui/task-editor.tsx`.
- [x] T017 [US3] [Plan:5.2] Implement bounded, cancellable GitHub PR polling and credential handling in `src/gui/github-pr-sync.ts` using the Step 1.1 research decision.
- [x] T018 [US3] [Plan:5.2] Start/stop polling with board lifecycle and apply guarded transitions through `src/gui/window.tsx` and `src/gui/kanban-storage.ts`.
- [x] T019 [US3] [Plan:5.3] Show linked PR state, last successful sync, stale status, and actionable sync errors in `src/gui/task-detail.tsx`, `src/gui/kanban.tsx`, and `src/gui/kanban.css`.
- [x] T020 [P] [US3] [Plan:5.2] Add mocked polling tests for draft/ready, review aggregation, changes requested, approval, merged/unmerged closed, stale snapshots, and failures in `tests/github-pr-sync.test.mjs`.
- [x] T021 [US3] [Plan:5.1,5.3] Test PR URL validation, link/unlink serialization, and credential exclusion from task records in `tests/board-tools.test.mjs` and `tests/kanban.test.mjs`.

## Phase 6: User Story 4 - Reopen a completed task (Priority: P2)

- [x] T022 [US4] [Plan:6.1] Add an explicit Done-to-Open reopen action in `src/gui/task-detail.tsx` and preserve task/session/PR history.
- [x] T023 [US4] [Plan:6.1] Test reopen and unchanged-merged-poll behavior in `tests/kanban.test.mjs` and `tests/github-pr-sync.test.mjs`.

## Phase 7: Verification and documentation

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
