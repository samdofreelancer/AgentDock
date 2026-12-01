# Feature Specification: Board Workflow UX

**Feature Branch**: `002-board-workflow-ux`
**Created**: 2026-12-01
**Status**: Draft
**Input**: Make the OpenCode Board workflow easier to scan and understand using high-information task cards, explicit session/PR state, transition attribution, and a compact activity timeline.

## Dependency

This feature depends on [Spec 001: Board Task Workflow](../001-board-task-workflow/spec.md)
for progress columns, linked-session state, Action Required blocker/request
records, GitHub PR state, and lifecycle transitions. This spec defines their
presentation and the workflow activity context required by the UI. It does not
redefine Spec 001 transition rules.

## User Scenarios & Testing

### User Story 1 - Scan task, session, and PR state on cards (Priority: P1)

As a developer, I want each board card to distinguish task status from linked
session and PR status, so I can understand what is happening without opening
each task.

**Why this priority**: The main purpose of the selected high-information
layout is reducing repeated drill-down during board triage.

**Independent Test**: Render cards representing tasks with no session/PR,
running and idle sessions, and draft/review/approved/merged/closed-unmerged
PRs. Verify that each available status is clearly labeled and kept distinct.

**Acceptance Scenarios**:

1. **Given** a task with a linked active session and a PR, **When** I view its
   card, **Then** the card labels task column, session state, and PR state as
   separate facts.
2. **Given** a task has no linked session or PR, **When** I view its card,
   **Then** unavailable states are omitted rather than shown as misleading
   values.
3. **Given** the linked session or PR state cannot currently be determined,
   **When** I view its card, **Then** the state is described as unknown or
   stale, not as idle or current.
4. **Given** a PR is closed without merge, **When** I view the card, **Then**
   it is distinguishable from a merged PR.

### User Story 2 - Triage human requests directly from the board (Priority: P1)

As a developer, I want affected task cards and an Action Required inbox to
show what response is needed, so I can prioritize and handle blockers without
adding another board column.

**Why this priority**: Permission and decision requests need clear ownership
and urgency instead of blending into ordinary in-progress work.

**Independent Test**: Create Permission and Decision request fixtures on
tasks in different progress columns; verify card badges, inbox counts and
grouping, request selection, and task/session navigation.

**Acceptance Scenarios**:

1. **Given** a task has pending Permission requests, **When** I view its card,
   **Then** it stays in its current progress column and shows an Action
   Required badge, unresolved count, and concise request context.
2. **Given** a task has pending Decision requests, **When** I view its card,
   **Then** it stays in its current progress column and shows an Action
   Required badge, unresolved count, and concise request context.
3. **Given** a task has requests from multiple linked sessions, **When** I
   open the inbox or task details, **Then** each unresolved request identifies
   its linked session and relevant context.
4. **Given** no request is pending, **When** I view a task card, **Then** no
   stale Action Required badge or pending count is shown.
5. **Given** requests are pending on one or more tasks, **When** I open the
   Action Required inbox, **Then** it shows the total unresolved count and
   lists each request grouped by task/session.
6. **Given** I open the inbox from the board header, **When** it appears,
   **Then** it shows requests across all tasks; when I open it from a task's
   badge, **Then** it selects or filters to that task's requests.
7. **Given** I select an inbox request, **When** I choose Open task, **Then**
   the board opens that task's details without changing its status or
   answering the request.
8. **Given** I select an inbox request, **When** I choose Review in session,
   **Then** the linked OpenCode session opens and focuses the pending request
   when the host supports it, otherwise opens the session; it does not answer
   the request automatically.
9. **Given** all requests for a task are resolved, **When** the board updates,
   **Then** the inbox item and card blocker badge disappear while the task
   remains in its current progress column.

### User Story 3 - Understand recent activity and why status changed (Priority: P1)

As a developer, I want to see what moved a task, who or what caused it, and
when it happened, so automatic workflow changes are explainable and recoverable.

**Why this priority**: Automatic session and GitHub transitions are easy to
misread unless their source is visible.

**Independent Test**: Apply user-, session/agent-, and GitHub-originated
workflow events and verify card summaries and the task's newest-first timeline.

**Acceptance Scenarios**:

1. **Given** a task status changed, **When** I view its card, **Then** its
   latest activity line identifies the event, actor/source, and relative time
   when available.
2. **Given** I open task details, **When** workflow activity exists, **Then**
   the timeline lists the newest events first with action, actor/source,
   timestamp, and reason/context when available.
3. **Given** a task has more than 20 workflow events, **When** I open its
   timeline, **Then** only the 20 most recent events are retained and shown.
4. **Given** an event source or reason is unavailable, **When** activity is
   shown, **Then** the UI uses a neutral source label or omits unavailable
   context instead of inventing attribution.
5. **Given** a task's GitHub poll fails, **When** I view its card or details,
   **Then** I can distinguish last-known PR state from current sync health and
   find the last successful sync time and error.

### User Story 4 - Receive clear feedback when starting a session (Priority: P1)

As a developer, I want the board to confirm when task session startup succeeds
or fails, so I know whether work actually began.

**Why this priority**: A silent or ambiguous start leaves users uncertain
about whether to retry and whether the task has moved.

**Independent Test**: Exercise successful session creation/linking, session
creation failure, linking failure, and prompt-send failure; verify feedback
matches the actual outcome.

**Acceptance Scenarios**:

1. **Given** session creation and task linking succeed, **When** start finishes,
   **Then** the board confirms the session is linked and shows the task's
   resulting status.
2. **Given** session creation or task linking fails, **When** start finishes,
   **Then** the board shows an actionable error and does not claim the session
   started successfully.
3. **Given** the session was created and linked but sending the initial prompt
   fails, **When** start finishes, **Then** the board reports that the session
   exists but the task prompt was not sent, rather than describing the entire
   operation as an unqualified failure or success.

### User Story 5 - Use a dense board accessibly at different widths (Priority: P2)

As a developer, I want high-information cards to remain readable and operable
on narrow board panels and with keyboard or assistive technology, so density
does not make the board harder to use.

**Why this priority**: The selected layout intentionally increases card
information and height, so responsive and accessible presentation is necessary.

**Independent Test**: Check representative cards at narrow and wide panel
widths, using keyboard navigation and accessibility semantics.

**Acceptance Scenarios**:

1. **Given** a narrow board panel, **When** I view cards, **Then** metadata can
   wrap and columns remain horizontally scrollable without hiding controls.
2. **Given** a long task, PR, branch, or request title, **When** it is shown
   on a card, **Then** text truncates without obscuring task actions, while the
   full value remains available in task details and accessible text.
3. **Given** a user navigates by keyboard or screen reader, **When** they
   inspect task metadata and actions, **Then** status and action meaning are
   available without hover and do not rely on color alone.
4. **Given** a user searches, filters by label/project, uses checklist
   progress, or interacts with custom columns, **When** high-information cards
   are enabled, **Then** those existing board behaviors continue to work.

### Edge Cases

- Session status may be unavailable because the server is disconnected. Show
  unknown/unavailable, not idle.
- PR snapshot freshness and PR lifecycle state are independent. For example,
  show “PR: Approved” and “Sync: stale” rather than replacing PR status with a
  single ambiguous indicator.
- A task may have both Permission and Decision requests, or multiple requests
  of one type. Show a useful card summary and expose every unresolved request
  in the inbox and task details.
- Opening the inbox from a task badge should keep the selected task's request
  in view when several requests exist.
- If the host cannot focus a specific pending request in a session, opening
  the linked session remains a valid fallback; never answer on the user's
  behalf.
- The newest activity may not be a status transition. Card summary should
  identify the event type so checklist edits or PR syncs are not presented as
  a column change.
- A task with no events yet displays no fabricated timeline.
- Truncation and wrapping must preserve visible actions, counts, accessible
  names, and keyboard focus.

## Requirements

### Functional Requirements

- **REQ-001**: Task cards MUST use a high-information layout and display task
  column, linked-session state, and linked-PR state as separately labeled
  values when available.
- **REQ-002**: Cards MUST distinguish running, idle, unknown/unavailable session
  state. They MUST NOT imply that an unlinked session exists.
- **REQ-003**: Cards MUST distinguish PR draft, ready/review, approved,
  changes-requested, merged, and closed-without-merge states when known.
  Unknown/stale synchronization health MUST be shown separately from PR state.
- **REQ-004**: A task with pending requests MUST remain in its current progress
  column and display an Action Required badge, unresolved request count, and a
  concise request context excerpt.
- **REQ-005**: Task details MUST expose each unresolved request with its type,
  associated session, and relevant context. The same task must be reachable
  from its inbox item.
- **REQ-006**: Workflow activity MUST identify the event, actor/source, and
  timestamp when those values are available. Missing attribution MUST NOT be
  fabricated.
- **REQ-007**: Cards MUST show a concise latest-activity summary identifying
  event type, actor/source, and relative time when available.
- **REQ-008**: Task details MUST show a newest-first workflow activity timeline
  containing no more than the 20 most recent events per task. Each event MUST
  include action, actor/source, timestamp, and reason/context when available.
- **REQ-009**: The feature MUST record sufficient structured workflow activity
  context for the card summary and timeline, reusing Spec 001 event data where
  available and recording additional provenance only when required.
- **REQ-010**: Task details MUST display task status separately from PR status,
  and show PR sync freshness, last successful sync time, and current sync
  errors when available.
- **REQ-011**: Starting a task session MUST provide success feedback only after
  session creation and task linking succeed. It MUST provide actionable failure
  feedback and accurately distinguish a created/linked session whose initial
  prompt failed to send.
- **REQ-012**: High-information cards MUST remain responsive in narrow panels;
  metadata may wrap and columns may scroll horizontally without hiding actions.
- **REQ-013**: Task, session, PR, and request status meaning MUST NOT rely on
  color alone. Controls and metadata MUST have accessible names and be
  operable without hover.
- **REQ-014**: Long card text MUST truncate or wrap without obscuring controls;
  full values MUST remain available in task details and accessible text.
- **REQ-015**: Existing board search/filter, label/project filtering,
  checklist progress, keyboard navigation, focus behavior, drag/drop, and
  custom columns MUST continue to work with the richer cards.
- **REQ-016**: Activity retention MUST be capped at the 20 most recent workflow
  events per task; adding a new event MUST discard older events beyond that
  limit.
- **REQ-017**: The board MUST provide an Action Required inbox affordance with
  the total unresolved-request count. Opening it from the board MUST list
  individual pending Permission/Decision requests grouped by task/session;
  opening it from a task badge MUST select or filter to that task's requests.
  Selecting an inbox item MUST allow Open task (open task details without
  changing state or answering) and Review in session (open the linked session,
  focusing the pending request when supported and otherwise opening the
  session). These actions MUST NOT answer a request automatically.

### Key Entities

- **Workflow activity event**: A structured task event with event type,
  timestamp, source/actor, and optional reason/context. The UI presents up to
  20 recent events.
- **Card status summary**: Separate task-column, linked-session, linked-PR,
  Action Required, sync-health, and latest-activity values derived from the
  task's available workflow data.

## Success Criteria

- **SC-001**: A user can identify task status, linked-session status, and PR
  status as distinct values from a card without opening task details.
- **SC-002**: A user can identify the type, count, and short context of pending
  Permission/Decision requests from the card; details identify each linked
  session/request.
- **SC-003**: A user can determine the latest workflow event, its source, and
  its time from a card, and inspect no more than 20 attributed recent events in
  task details.
- **SC-004**: Session-start feedback accurately distinguishes full success,
  startup/link failure, and prompt-send failure.
- **SC-005**: At narrow board widths and with keyboard/screen-reader
  interaction, all metadata and task actions remain understandable and
  operable.
- **SC-006**: Existing board interactions and filtering continue working with
  high-information cards.
- **SC-007**: A user can open the inbox from the board or an affected task,
  identify each pending request and its task/session, and navigate to task
  details or the linked session without changing task progress or implicitly
  answering a request.

## Assumptions

- Spec 001 is implemented first or provides a compatible source for progress
  columns, session state, blocker/request records, PR state, and GitHub sync
  information.
- One primary PR per task is the Spec 001 baseline; Spec 002 does not add
  multiple-PR aggregation.
- Workflow event history is stored with the existing task data and capped at
  20 entries per task.
- Action Required is a blocker overlay, not a progress column. Resolving all
  requests clears the blocker without moving the task to another progress
  column.
- Relative time is shown on cards; exact timestamps are available in task
  details.
- The approved design and selected visual direction are recorded in
  [the UX design](../../docs/superpowers/specs/2026-12-01-board-workflow-ux-design.md).
