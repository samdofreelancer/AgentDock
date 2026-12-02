# Implementation Plan: Board Workflow UX

**Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

## Summary

Improve the OpenCode Board's at-a-glance usability using the selected
high-information card layout. Show task, linked-session, and GitHub PR state
separately; surface Action Required inbox items, task badges, and latest activity; provide a
20-event task timeline; and accurately report session-start outcomes. This
feature depends on workflow data and transitions from [Spec 001](../001-board-task-workflow/spec.md)
and must not duplicate or change its rules.

## Technical Context

**Language/Version**: TypeScript, ESM; Bun build and Node.js test runner.
**Primary Dependencies**: SolidJS, `@opencode/plugin` 2.2.0, Effect Schema,
existing scoped CSS and theme tokens.
**Storage**: Existing OpenCode GUI global board store. Workflow fields and
statuses are provided by Spec 001; this feature adds a bounded 20-event
workflow timeline only if not already provided.
**Testing**: `node:test`, Effect Schema round-trip tests, `bun run check`, and
OpenCode Desktop smoke checks.
**Target Platform**: OpenCode Desktop plugin GUI.
**Performance Goals**: Card summaries derive from existing task/session/PR
data without adding GitHub polling or per-render network requests. Keep
timeline append/trim work bounded to 20 events per task.
**Constraints**:

- Spec 001 is an implementation prerequisite for actual workflow/session/PR
  states. Do not implement its transition engine again here.
- Keep global board storage, existing custom columns, filters, keyboard/focus
  semantics, and drag/drop behavior.
- Display unknown states honestly; do not infer missing actor/reason metadata.
- Use theme tokens and accessible labels; do not rely on color alone.
- No repository constitution or project topology exists.

## Constitution Check

No `constitution.md` exists. Apply repository-level design constraints:

| Principle | Result | Evidence |
|---|---|---|
| Preserve existing board behavior and data | PASS | Additive card/detail presentation; no custom-column/filter changes. |
| Reuse shared global board state | PASS | Extend task workflow metadata only; no second store. |
| Keep UI accessible and errors explicit | PASS | Text labels, keyboard-operable controls, accurate start and sync feedback. |
| Validate through existing project tooling | PASS | Focused `node:test`, `bun run check`, and Desktop smoke test. |

## Applied Guidelines

No matching `skills/guidelines/` directory was found. Follow existing
`docs/development.md` and UI patterns: SolidJS components in `kanban.tsx` and
`task-detail.tsx`, Effect Schema persisted data, scoped selectors in
`kanban.css`, and focused `node:test` coverage.

## Implementation Steps

### Phase 1: Foundational presentation and activity model

#### Step 1.1: Confirm Spec 001 workflow data integration
- **Requirements**: REQ-001 through REQ-010, REQ-016
- **Design inputs**: Spec 001 final schema/implementation;
  `src/gui/kanban-model.ts`, `src/gui/kanban.tsx`,
  `src/gui/task-detail.tsx`.
- **Description**: Before implementation, identify the final Spec 001 task
  fields/events for session state, requests, PR/sync data, transition
  attribution, and activity. Reuse those shapes. Record any minimal additional
  presentation event fields in this plan's implementation notes; do not
  fork/redefine Spec 001 status rules.

#### Step 1.2: Add bounded workflow activity data and summary helpers
- **Requirements**: REQ-006, REQ-007, REQ-008, REQ-009, REQ-016
- **Design inputs**: `src/gui/kanban-model.ts`,
  `src/gui/kanban-storage.ts`, approved UX design.
- **Description**: Add or adapt a typed workflow activity event and pure
  helpers to append, trim to the newest 20, and derive latest activity.
  Preserve old tasks and avoid fabricated actor/reason values. Reuse Spec 001
  provenance when present.

### Phase 2: User Story 1 - Scan task, session, and PR state on cards (Priority: P1)

#### Step 2.1: Render distinct task/session/PR state on cards
- **Requirements**: REQ-001, REQ-002, REQ-003
- **Design inputs**: `src/gui/kanban.tsx`,
  `src/gui/kanban-model.ts`, `src/gui/kanban.css`, Spec 001 task fields.
- **Description**: Extend `TaskSummary` with separately labeled task status,
  session state, and PR lifecycle. Represent unknown/unavailable states
  distinctly; distinguish closed-unmerged from merged and do not conflate PR
  state with sync health.

### Phase 3: User Story 2 - Triage human requests directly from the board (Priority: P1)

#### Step 3.1: Show pending request summaries and details
- **Requirements**: REQ-004, REQ-005
- **Design inputs**: `src/gui/kanban.tsx`, `src/gui/task-detail.tsx`,
  `src/gui/kanban.css`, Spec 001 request schema.
- **Description**: Keep affected tasks in their current progress columns and
  show an Action Required badge, unresolved count, and concise context excerpt
  on their cards. In task details, show every pending request with linked
  session identity and enough context to act. Do not create a dedicated
  Action Required column or change request creation, resolution, or
  task-transition logic.

### Phase 4: User Story 3 - Understand recent activity and why status changed (Priority: P1)

#### Step 4.1: Attribute status changes and summarize latest activity
- **Requirements**: REQ-006, REQ-007, REQ-009
- **Design inputs**: Spec 001 transition provenance, `src/gui/kanban.tsx`,
  `src/gui/kanban-model.ts`.
- **Description**: Record only missing structured workflow event context
  required for the UX. Render latest event type, actor/source, and relative
  time on cards. Distinguish status changes from other task activity and never
  invent attribution.

#### Step 4.2: Render the 20-event timeline and sync-health details
- **Requirements**: REQ-008, REQ-010, REQ-016
- **Design inputs**: `src/gui/task-detail.tsx`, `src/gui/kanban-model.ts`,
  `src/gui/kanban-storage.ts`.
- **Description**: Show task status separately from PR state; include last
  successful PR sync and current error/staleness. Render a newest-first
  workflow timeline capped at 20 events per task, with exact time and
  attribution/reason when available.

### Phase 5: User Story 4 - Receive clear feedback when starting a session (Priority: P1)

#### Step 5.1: Present precise session-start outcomes
- **Requirements**: REQ-011
- **Design inputs**: `src/gui/start-session.ts`, `src/gui/task-detail.tsx`,
  `src/gui/kanban.tsx`, `tests/` session launcher coverage.
- **Description**: Confirm success only after session creation and linking.
  Distinguish creation/link failure from prompt-send failure after the session
  already exists. Keep task status movement governed by Spec 001.

### Phase 6: User Story 5 - Use a dense board accessibly at different widths (Priority: P2)

#### Step 6.1: Make rich cards responsive and accessible
- **Requirements**: REQ-012, REQ-013, REQ-014, REQ-015
- **Design inputs**: `src/gui/kanban.tsx`, `src/gui/task-detail.tsx`,
  `src/gui/kanban.css`, current `tests/kanban.test.mjs`.
- **Description**: Support wrapping and truncation without obscuring actions;
  expose full values accessibly; keep status meanings textual; ensure no
  hover-only metadata/actions and preserve existing filtering, labels,
  checklist, keyboard, focus, drag/drop, and custom-column behavior.

### Phase 7: Verification and documentation

#### Step 7.1: Validate UX, persistence compatibility, and existing board behavior
- **Requirements**: REQ-001 through REQ-017
- **Design inputs**: All preceding steps, `docs/development.md`,
  `tests/kanban.test.mjs`, `tests/kanban-storage.test.mjs`.
- **Description**: Test card-state derivation, accessible text, event attribution
  and retention cap, session-start outcome cases, schema round-trip, and
  existing board interactions and both inbox entry/navigation paths. Run
  `bun run check`; manually inspect the selected UI in OpenCode Desktop at
  narrow/wide widths without mutating unrelated user board data. Document the
  UX behavior and test steps.

### Phase 8: Action Required inbox navigation

#### Step 8.1: Open, filter, and navigate individual pending requests
- **Requirements**: REQ-005, REQ-017
- **Design inputs**: Approved UX design; `src/gui/kanban.tsx`,
  `src/gui/task-detail.tsx`, `src/gui/board-bridge.ts`,
  `src/gui/kanban-model.ts`, and existing session navigation.
- **Description**: Add a board-level Action Required affordance showing the
  total unresolved-request count and an inbox listing individual requests
  grouped by task/session. Opening from a task badge selects or filters that
  task's requests. Selecting an item shows its context; Open task opens task
  details without mutating state, while Review in session opens the linked
  session and focuses the pending request when supported, otherwise opens the
  session. Neither action may answer the request.

## Project Structure

```text
src/gui/
  kanban-model.ts        # activity schema, retention, card summary helpers
  kanban-storage.ts      # compatible activity persistence
  kanban.tsx             # high-information board cards/latest activity
  task-detail.tsx        # request, PR/sync details, activity timeline
  board-bridge.ts        # existing session navigation integration
  start-session.ts       # precise startup result propagation
  kanban.css             # responsive accessible rich-card presentation
tests/
  kanban.test.mjs         # activity, inbox, and status summary helpers
  kanban-storage.test.mjs # old board compatibility
  start-session.test.mjs  # start outcome distinction (new if needed)
specs/002-board-workflow-ux/
  spec.md
  plan.md
  tasks.md
  research.md
  checkpoints/
    spec-to-plan.yaml
    plan-to-tasks.yaml
```

## Testing Strategy

- **appType**: OpenCode Desktop plugin UI.
- **Critical user journeys**:
  1. Scan task, session, and PR states without opening cards.
  2. Identify and inspect one or more Permission/Decision blockers.
  3. Understand the actor, reason, and time for a recent transition.
  4. Inspect the 20-event timeline and PR sync failure/freshness separately.
  5. Start a session and receive accurate success/link/prompt failure feedback.
  6. Operate the board at narrow/wide widths using keyboard and assistive
     labels while preserving filters and task controls.
  7. Open the inbox from the board and a task badge; navigate to task details
     or a linked session without changing state or answering a request.
- **Primary validation stack**: Pure helper and component-model `node:test`
  tests, Effect Schema encode/decode, `bun run check`, Desktop smoke and visual
  check.
- **Fallback matrix**:
  - `ui-tier`: Desktop visual check → structural/component and accessibility
    semantics tests. Gap: static tests cannot confirm native rendering.
  - `persistence-tier`: live OpenCode storage round-trip → in-memory store
    fixtures. Gap: fixtures do not verify host storage implementation.
- **Environment requirements**: Bun, Node.js, installed dependencies, and
  OpenCode Desktop for the final visual check.
- **Known gaps**: Must be implemented against Spec 001's final task/event data.
  If Spec 001 does not expose a status/source event, add only the provenance
  needed by REQ-009 without changing its transition semantics.
- **Test data strategy**: Use isolated fixtures for every session/PR/request
  state and 0, 1, 20, and 21 activity events. Avoid mutating user board data
  during Desktop checks.
- **Acceptance criteria**: Every REQ maps to tests/evidence; `bun run check`
  passes; all 21-event fixtures retain only the newest 20; Desktop check
  confirms the rich layout at narrow and wide widths and verifies both inbox
  entry points and non-mutating task/session navigation, including fallback
  when the host cannot focus a specific request.
- **Validation review expectations**: Confirm labels distinguish task/session/
  PR/sync state, missing data is not misrepresented, no color-only meaning,
  keyboard users can reach actions, and Spec 001 transition behavior remains
  unchanged.

## Complexity Tracking

No constitution violations are identified. The capped activity list is the
minimum additional data needed to make automatic transitions explainable while
preventing unbounded growth in the shared board store.

## Tasks

### Phase 1: Foundational presentation and activity model

- [ ] T001 [Plan:1.1] Inspect Spec 001 implementation/data fields and document the exact UX integration mapping in `specs/002-board-workflow-ux/research.md`.
- [ ] T002 [Plan:1.2] Add or adapt typed workflow activity and latest-20 append/trim helpers in `src/gui/kanban-model.ts`.
- [ ] T003 [Plan:1.2] Test event attribution, newest-first ordering, no fabricated data, and 0/1/20/21 event retention in `tests/kanban.test.mjs`.
- [ ] T004 [Plan:1.2] Add compatible optional activity persistence to `src/gui/kanban-model.ts` and `src/gui/kanban-storage.ts`, preserving old board data.
- [ ] T005 [Plan:1.2] Test legacy task decode/encode and activity retention through storage fixtures in `tests/kanban-storage.test.mjs`.

### Phase 2: User Story 1 - Scan task, session, and PR state on cards (Priority: P1)

- [ ] T006 [US1] [Plan:2.1] Derive separately labeled task/session/PR and sync states in `src/gui/kanban.tsx` using Spec 001 task fields.
- [ ] T007 [US1] [Plan:2.1] Add card metadata layout and styles in `src/gui/kanban.css`, including explicit unknown and closed-unmerged states.
- [ ] T008 [US1] [Plan:2.1] Test card summary derivation for absent, running, idle, unknown, stale, draft, review, approved, merged, and closed-unmerged states in `tests/kanban.test.mjs`.

### Phase 3: User Story 2 - Triage human requests directly from the board (Priority: P1)

- [ ] T009 [US2] [Plan:3.1] Render request type, unresolved count, and concise context excerpt as an Action Required badge on affected cards without changing their progress column in `src/gui/kanban.tsx`.
- [ ] T010 [US2] [Plan:3.1] Show each unresolved request with type, linked session, and context in `src/gui/task-detail.tsx`.
- [ ] T011 [US2] [Plan:3.1] Style request summaries and pending indicators in `src/gui/kanban.css`.
- [ ] T012 [US2] [Plan:3.1] Test summaries for mixed request types, multiple sessions, partial resolution, no pending requests, and unchanged progress columns in `tests/kanban.test.mjs`.

### Phase 4: User Story 3 - Understand recent activity and why status changed (Priority: P1)

- [ ] T013 [US3] [Plan:4.1] Record only missing workflow event source/reason fields from Spec 001 transitions and derive latest activity in `src/gui/kanban-model.ts`.
- [ ] T014 [US3] [Plan:4.1] Show event type, actor/source, and relative time on cards in `src/gui/kanban.tsx`.
- [ ] T015 [US3] [Plan:4.2] Render separate task/PR/sync status and newest-first 20-event timeline in `src/gui/task-detail.tsx`.
- [ ] T016 [US3] [Plan:4.2] Style timeline, exact timestamps, and sync freshness/error presentation in `src/gui/kanban.css`.
- [ ] T017 [US3] [Plan:4.1,4.2] Test status vs PR state, event attribution, missing metadata, sync error/staleness, and 20-entry timeline display in `tests/kanban.test.mjs`.

### Phase 5: User Story 4 - Receive clear feedback when starting a session (Priority: P1)

- [ ] T018 [US4] [Plan:5.1] Propagate distinct session-created/linked, startup failure, and prompt-send failure outcomes through `src/gui/start-session.ts` and `src/gui/task-detail.tsx`.
- [ ] T019 [US4] [Plan:5.1] Test start success, create/link failure, and prompt-send failure messages in `tests/start-session.test.mjs`.

### Phase 6: User Story 5 - Use a dense board accessibly at different widths (Priority: P2)

- [ ] T020 [US5] [Plan:6.1] Implement responsive wrapping/truncation and non-color state cues in `src/gui/kanban.css`.
- [ ] T021 [US5] [Plan:6.1] Provide accessible full-value labels and keyboard-operable task metadata/actions in `src/gui/kanban.tsx` and `src/gui/task-detail.tsx`.
- [ ] T022 [US5] [Plan:6.1] Verify existing filters, checklist, drag/drop, focus behavior, and custom columns remain intact in focused board tests.

### Phase 7: Verification and documentation

- [ ] T023 [Plan:7.1] Run focused tests and `bun run check`; resolve UX regressions introduced by the rich-card presentation.
- [ ] T024 [P] [Plan:7.1] Update `docs/development.md` with card metadata, activity timeline, session feedback, and Desktop verification instructions.
- [ ] T025 [Plan:7.1] Inspect the board in OpenCode Desktop at narrow and wide widths using read-only sample content; verify inbox entry points and navigation, and confirm existing user board data is unchanged.

### Phase 8: Action Required inbox navigation

- [ ] T026 [Plan:8.1] Add a board-level Action Required inbox with total unresolved count, requests grouped by task/session, and task-badge entry filtered to that task in `src/gui/kanban.tsx` and `src/gui/kanban.css`.
- [ ] T027 [Plan:8.1] Implement request selection plus Open task and Review in session actions; open task details without mutation, focus the pending request when host-supported or fall back to opening its linked session, and never answer automatically in `src/gui/kanban.tsx`, `src/gui/task-detail.tsx`, and `src/gui/board-bridge.ts`.
- [ ] T028 [Plan:8.1] Test inbox counts/grouping, board-wide and task-filtered entry, request selection, and non-mutating task/session navigation including unsupported-focus fallback in `tests/kanban.test.mjs` and `tests/plugin.test.mjs`.

## Requirement Mapping

| REQ ID | Description | Plan Items | Implementation Evidence |
|--------|-------------|------------|------------------------|
| REQ-001 | High-information cards distinguish task/session/PR states | 2.1 | `src/gui/kanban.tsx`, `src/gui/kanban.css` |
| REQ-002 | Accurate linked-session state | 2.1 | `src/gui/kanban.tsx`, `tests/kanban.test.mjs` |
| REQ-003 | PR lifecycle distinct from sync freshness | 2.1, 4.2 | `src/gui/kanban.tsx`, `src/gui/task-detail.tsx` |
| REQ-004 | Blocker badge/count/context while preserving task progress | 3.1 | `src/gui/kanban.tsx`, `src/gui/kanban.css` |
| REQ-005 | Per-request detail and linked session context reachable from inbox | 3.1, 8.1 | `src/gui/task-detail.tsx`, `src/gui/kanban.tsx` |
| REQ-006 | Structured activity attribution | 1.2, 4.1 | `src/gui/kanban-model.ts`, `src/gui/kanban-storage.ts` |
| REQ-007 | Latest activity card summary | 4.1 | `src/gui/kanban.tsx`, `src/gui/kanban-model.ts` |
| REQ-008 | Newest-first 20-event detail timeline | 1.2, 4.2 | `src/gui/kanban-model.ts`, `src/gui/task-detail.tsx` |
| REQ-009 | Capture sufficient workflow activity context | 1.1, 1.2, 4.1 | `specs/002-board-workflow-ux/research.md`, `src/gui/kanban-model.ts` |
| REQ-010 | Separate task/PR/sync detail | 4.2 | `src/gui/task-detail.tsx`, `src/gui/kanban.css` |
| REQ-011 | Accurate session-start feedback | 5.1 | `src/gui/start-session.ts`, `src/gui/task-detail.tsx` |
| REQ-012 | Responsive cards and visible controls | 6.1 | `src/gui/kanban.css` |
| REQ-013 | Accessible textual state and controls | 6.1 | `src/gui/kanban.tsx`, `src/gui/task-detail.tsx` |
| REQ-014 | Truncated card text with full accessible values | 6.1 | `src/gui/kanban.tsx`, `src/gui/kanban.css` |
| REQ-015 | Preserve existing board interactions | 6.1, 7.1 | `src/gui/kanban.tsx`, `tests/kanban.test.mjs` |
| REQ-016 | Cap activity at 20 events per task | 1.2 | `src/gui/kanban-model.ts`, `tests/kanban.test.mjs` |
| REQ-017 | Action Required inbox and task/session navigation | 8.1 | `src/gui/kanban.tsx`, `src/gui/task-detail.tsx`, `src/gui/board-bridge.ts`, `tests/kanban.test.mjs` |
