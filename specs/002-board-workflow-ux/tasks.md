# Tasks: Board Workflow UX

> Source: [spec.md](./spec.md) and [plan.md](./plan.md). The same checklist is
> embedded in the plan for phase-level traceability.

**Prerequisite**: Spec 001 workflow state and transition implementation, or
equivalent compatible fields/events, must be available before UI integration.

## Phase 1: Foundational presentation and activity model

- [ ] T001 [Plan:1.1] Inspect Spec 001 implementation/data fields and document the exact UX integration mapping in `specs/002-board-workflow-ux/research.md`.
- [ ] T002 [Plan:1.2] Add or adapt typed workflow activity and latest-20 append/trim helpers in `src/gui/kanban-model.ts`.
- [ ] T003 [Plan:1.2] Test event attribution, newest-first ordering, no fabricated data, and 0/1/20/21 event retention in `tests/kanban.test.mjs`.
- [ ] T004 [Plan:1.2] Add compatible optional activity persistence to `src/gui/kanban-model.ts` and `src/gui/kanban-storage.ts`, preserving old board data.
- [ ] T005 [Plan:1.2] Test legacy task decode/encode and activity retention through storage fixtures in `tests/kanban-storage.test.mjs`.

## Phase 2: User Story 1 - Scan task, session, and PR state on cards (Priority: P1)

- [ ] T006 [US1] [Plan:2.1] Derive separately labeled task/session/PR and sync states in `src/gui/kanban.tsx` using Spec 001 task fields.
- [ ] T007 [US1] [Plan:2.1] Add card metadata layout and styles in `src/gui/kanban.css`, including explicit unknown and closed-unmerged states.
- [ ] T008 [US1] [Plan:2.1] Test card summary derivation for absent, running, idle, unknown, stale, draft, review, approved, merged, and closed-unmerged states in `tests/kanban.test.mjs`.

## Phase 3: User Story 2 - Triage human requests directly from the board (Priority: P1)

- [ ] T009 [US2] [Plan:3.1] Render request type, unresolved count, and concise context excerpt as an Action Required badge on affected cards without changing their progress column in `src/gui/kanban.tsx`.
- [ ] T010 [US2] [Plan:3.1] Show each unresolved request with type, linked session, and context in `src/gui/task-detail.tsx`.
- [ ] T011 [US2] [Plan:3.1] Style request summaries and pending indicators in `src/gui/kanban.css`.
- [ ] T012 [US2] [Plan:3.1] Test summaries for mixed request types, multiple sessions, partial resolution, no pending requests, and unchanged progress columns in `tests/kanban.test.mjs`.

## Phase 4: User Story 3 - Understand recent activity and why status changed (Priority: P1)

- [ ] T013 [US3] [Plan:4.1] Record only missing workflow event source/reason fields from Spec 001 transitions and derive latest activity in `src/gui/kanban-model.ts`.
- [ ] T014 [US3] [Plan:4.1] Show event type, actor/source, and relative time on cards in `src/gui/kanban.tsx`.
- [ ] T015 [US3] [Plan:4.2] Render separate task/PR/sync status and newest-first 20-event timeline in `src/gui/task-detail.tsx`.
- [ ] T016 [US3] [Plan:4.2] Style timeline, exact timestamps, and sync freshness/error presentation in `src/gui/kanban.css`.
- [ ] T017 [US3] [Plan:4.1,4.2] Test status vs PR state, event attribution, missing metadata, sync error/staleness, and 20-entry timeline display in `tests/kanban.test.mjs`.

## Phase 5: User Story 4 - Receive clear feedback when starting a session (Priority: P1)

- [ ] T018 [US4] [Plan:5.1] Propagate distinct session-created/linked, startup failure, and prompt-send failure outcomes through `src/gui/start-session.ts` and `src/gui/task-detail.tsx`.
- [ ] T019 [US4] [Plan:5.1] Test start success, create/link failure, and prompt-send failure messages in `tests/start-session.test.mjs`.

## Phase 6: User Story 5 - Use a dense board accessibly at different widths (Priority: P2)

- [ ] T020 [US5] [Plan:6.1] Implement responsive wrapping/truncation and non-color state cues in `src/gui/kanban.css`.
- [ ] T021 [US5] [Plan:6.1] Provide accessible full-value labels and keyboard-operable task metadata/actions in `src/gui/kanban.tsx` and `src/gui/task-detail.tsx`.
- [ ] T022 [US5] [Plan:6.1] Verify existing filters, checklist, drag/drop, focus behavior, and custom columns remain intact in focused board tests.

## Phase 7: Verification and documentation

- [ ] T023 [Plan:7.1] Run focused tests and `bun run check`; resolve UX regressions introduced by the rich-card presentation.
- [ ] T024 [P] [Plan:7.1] Update `docs/development.md` with card metadata, activity timeline, session feedback, and Desktop verification instructions.
- [ ] T025 [Plan:7.1] Inspect the board in OpenCode Desktop at narrow and wide widths using read-only sample content; verify inbox entry points and navigation, and confirm existing user board data is unchanged.

## Phase 8: Action Required inbox navigation

- [ ] T026 [Plan:8.1] Add a board-level Action Required inbox with total unresolved count, requests grouped by task/session, and task-badge entry filtered to that task in `src/gui/kanban.tsx` and `src/gui/kanban.css`.
- [ ] T027 [Plan:8.1] Implement request selection plus Open task and Review in session actions; open task details without mutation, focus the pending request when host-supported or fall back to opening its linked session, and never answer automatically in `src/gui/kanban.tsx`, `src/gui/task-detail.tsx`, and `src/gui/board-bridge.ts`.
- [ ] T028 [Plan:8.1] Test inbox counts/grouping, board-wide and task-filtered entry, request selection, and non-mutating task/session navigation including unsupported-focus fallback in `tests/kanban.test.mjs` and `tests/plugin.test.mjs`.
