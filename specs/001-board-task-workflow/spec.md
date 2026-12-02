# Feature Specification: Board Task Workflow

**Feature Branch**: `001-board-task-workflow`
**Created**: 2026-12-01
**Status**: Implementation complete; automated and Desktop smoke verification passed
**Input**: Add a task workflow to the OpenCode Desktop board that follows work from session start through human action, GitHub PR review, merge, and reopen.

## User Scenarios & Testing

### User Story 1 - Start work from an Open task (Priority: P1)

As a developer, I want starting a session from an Open board task to mark it
In progress, so the board reflects work that has actually begun.

**Why this priority**: This establishes the first automatic lifecycle transition
and prevents the board from showing started work as untouched.

**Independent Test**: Start a session from an Open task and verify the task
moves to In progress only after the session is created and linked.

**Acceptance Scenarios**:

1. **Given** a task in Open, **When** I start a session from that task and the
   session is successfully created and linked, **Then** the task moves to In
   progress and keeps its session link.
2. **Given** a task in Open, **When** starting its session fails, **Then** the
   task remains in Open and the failure is surfaced.
3. **Given** a task in a custom or unrelated column, **When** I start a
   session, **Then** the task's status is not silently changed.

### User Story 2 - See and resolve a human action request (Priority: P1)

As a developer, I want explicit OpenCode permission or decision requests
surfaced in an Action Required inbox and on their task cards, so I can respond
without losing sight of the task's progress stage.

**Why this priority**: A blocked session needs a visible, actionable state
rather than appearing to be ordinary work in progress.

**Independent Test**: Raise explicit Permission and Decision requests for
linked sessions, verify the inbox items and per-task blocker badge, then
resolve the requests and verify the task retains its progress stage.

**Acceptance Scenarios**:

1. **Given** a task with a linked session, **When** that session raises an
   explicit permission request, **Then** the task stays in its current
   progress column and gains a Permission blocker with its pending context.
2. **Given** a task with a linked session, **When** that session raises an
   explicit decision request, **Then** the task stays in its current progress
   column and gains a Decision blocker with its pending context.
3. **Given** a task with one or more pending requests across linked sessions,
   **When** only some requests are resolved, **Then** its blocker remains
   active and only unresolved requests remain actionable in the inbox.
4. **Given** all pending requests for a task have been answered, **When** the
   board receives their resolution, **Then** the blocker clears and the task
   remains in the same progress column it occupied before resolution.
5. **Given** a session message that merely contains language resembling a
   permission or decision request, **When** no explicit request signal exists,
   **Then** the board does not infer a state change from that text.

### User Story 3 - Follow a task through GitHub PR review and merge (Priority: P1)

As a developer, I want a task linked to its GitHub pull request to follow
review and merge outcomes, so the board accurately shows work awaiting changes,
approval, or merge.

**Why this priority**: Review and merge are the main completion stages after
the agent or developer has finished implementation.

**Independent Test**: Link a task to a GitHub PR and simulate draft, ready,
reviewed, changed, approved, merged, and unmerged-closed states. Verify the
task's column, PR details, and sync status at each step.

**Acceptance Scenarios**:

1. **Given** a task with a linked draft PR, **When** the board synchronizes,
   **Then** the draft alone does not move the task into Review.
2. **Given** a task in In progress with a linked PR, **When** the PR is marked
   ready for review, **Then** the task moves to Review.
3. **Given** a task in Review with a linked PR, **When** the latest review from
   any reviewer is `CHANGES_REQUESTED`, **Then** the task moves to In progress.
4. **Given** a task in Review with a linked PR, **When** at least one reviewer
   has a latest `APPROVED` review and no reviewer has a latest
   `CHANGES_REQUESTED` review, **Then** the task moves to Waiting Merge.
5. **Given** an approved PR, **When** a new `CHANGES_REQUESTED` review arrives
   before merge, **Then** the task moves back to In progress.
6. **Given** a task with a linked PR, **When** the PR is merged, **Then** the
   task moves to Done.
7. **Given** a task with a linked PR, **When** the PR is closed without merge,
   **Then** the task is not marked Done and the board shows that the PR is
   closed and unmerged.
8. **Given** the PR state has not changed since the last successful sync,
   **When** polling runs, **Then** it does not undo a manual task move.
9. **Given** GitHub cannot be reached or a refresh fails, **When** the board
   displays the task, **Then** it retains the last known PR state, indicates
   that the state may be stale, and shows the last successful sync time.
10. **Given** a task with a linked PR, **When** I open task details, **Then**
    the PR reference and its latest known state are visible.

### User Story 4 - Reopen a completed task (Priority: P2)

As a developer, I want to move a Done task back to Open, so I can resume work
or correct a task that was completed prematurely.

**Why this priority**: Reopening is less frequent than the main lifecycle, but
is necessary to recover from incorrect completion or newly discovered work.

**Independent Test**: Reopen a Done task and verify its board placement changes
without losing task history or linked sessions/PR.

**Acceptance Scenarios**:

1. **Given** a task in Done, **When** I reopen it, **Then** it moves to Open and
   retains its description, history, session links, and PR link.
2. **Given** a reopened task whose PR remains merged, **When** a routine poll
   returns the same merged state, **Then** the task remains Open.

### Edge Cases

- Several linked sessions may each have pending Permission or Decision
  requests. The task's blocker remains active until all are resolved; its
  progress column remains independent of that blocker.
- A new change-request review after approval returns an unmerged task to In
  progress.
- A task may have no linked PR; GitHub review and merge transitions do not
  apply until one is explicitly linked.
- A PR may be inaccessible because of missing credentials, permissions, rate
  limits, or network failure. The board preserves the last known state and
  reports the sync problem without blocking manual board use.
- A task may be moved manually while GitHub is polling. A poll of unchanged PR
  state must not revert that move.
- Existing tasks may already use custom columns. Adding workflow columns must
  not move those tasks or delete custom columns.
- During migration from the earlier workflow, tasks in the built-in Action
  Required column move to In progress; their request records and history are
  retained, and unresolved requests remain visible as blockers. The built-in
  Action Required column is removed. Other task statuses and custom columns
  remain unchanged.

## Requirements

### Functional Requirements

- **REQ-001 (FR-001)**: The default board workflow MUST include the progress
  columns Open, In progress, Review, Waiting Merge, and Done. Action Required
  MUST be represented as a pending-request blocker overlay, not as a board
  column.
- **REQ-002 (FR-002)**: The board MUST move an Open task to In progress after a
  board-started session has been successfully created and linked. A failed
  session start MUST leave the task's status unchanged and surface the error.
- **REQ-003 (FR-003)**: The board MUST represent explicit human requests
  associated with linked sessions as Action Required blockers without
  changing the task's progress column. It MUST NOT infer requests from
  arbitrary session text.
- **REQ-004 (FR-004)**: Each pending Action Required item MUST be typed as Permission or
  Decision and retain enough request context for the user to respond.
- **REQ-005 (FR-005)**: When multiple linked sessions have pending requests,
  the task MUST retain its progress column and remain blocked until every
  pending request is resolved.
- **REQ-006 (FR-006)**: Once all pending requests are resolved, the board MUST
  clear the blocker without changing the task's progress column.
- **REQ-007 (FR-007)**: A task MUST support one primary GitHub PR reference that can be
  explicitly linked and viewed in task details.
- **REQ-008 (FR-008)**: The board MUST periodically synchronize the linked PR state
  without requiring a hosted webhook service.
- **REQ-009 (FR-009)**: A draft PR MUST NOT, by itself, move a task into Review. A PR
  marked ready for review MUST move an In progress task to Review.
- **REQ-010 (FR-010)**: The board MUST determine each reviewer's current review state
  using that reviewer's latest submitted review. An outstanding latest
  `CHANGES_REQUESTED` review MUST take precedence over approvals and move the
  task to In progress.
- **REQ-011 (FR-011)**: When no reviewer has an outstanding latest
  `CHANGES_REQUESTED` review and at least one reviewer has a latest
  `APPROVED` review, the board MUST move a task in Review to Waiting Merge.
- **REQ-012 (FR-012)**: When the linked PR is merged, the board MUST move the task to
  Done. A PR closed without merge MUST NOT mark the task Done.
- **REQ-013 (FR-013)**: The board MUST distinguish GitHub-driven state changes from
  routine unchanged-state polling so unchanged PR state does not undo manual
  task movement.
- **REQ-014 (FR-014)**: The board MUST show the last successful PR sync time and surface
  sync errors. On a failed refresh, it MUST retain the last known PR state.
- **REQ-015 (FR-015)**: A user MUST be able to reopen a Done task into Open. Reopening
  MUST retain task history and linked sessions/PR, and routine polling of the
  same merged PR MUST NOT immediately mark it Done again.
- **REQ-016 (FR-016)**: Schema evolution MUST preserve existing tasks, task
  metadata, session links, task ordering, and custom columns. Existing task
  statuses MUST remain unchanged except tasks in the legacy built-in Action
  Required column, which MUST migrate to In progress while retaining request
  records and history; the built-in Action Required column MUST be removed.
- **REQ-017 (FR-017)**: GitHub credentials MUST NOT be stored in task data. The board
  MUST use an existing authenticated credential source for private PRs where
  available and clearly report when it cannot access a PR.
- **REQ-018 (FR-018)**: If OpenCode does not expose a required permission or decision
  request signal to the board, the workflow MUST provide an explicit user or
  agent action to record the request rather than infer it from text.

### Key Entities

- **Task**: Existing board item with a status, content, and linked sessions;
  gains an optional primary GitHub PR reference and workflow request/history
  state.
- **Pending human request**: A Permission or Decision request associated with
  a linked session, including its context and whether it has been resolved.
- **GitHub PR state**: The linked pull request's readiness, latest per-reviewer
  review states, merge/closed status, and last successful synchronization
  information.

## Success Criteria

- **SC-001**: Starting a session from an Open task changes it to In progress
  only after successful creation and linking; failed starts leave it unchanged.
- **SC-002**: Every explicit permission or decision request is visible as a
  typed Action Required blocker. The task remains in its progress column
  while requests are pending and retains that column when the last request is
  resolved.
- **SC-003**: For a linked PR, ready-for-review, latest-review outcome, and
  merged state produce the corresponding Review, In progress, Waiting Merge,
  and Done transitions as specified.
- **SC-004**: No failed GitHub refresh or unchanged PR poll silently loses
  known PR state or reverts a manual move/reopen.
- **SC-005**: Existing board data and custom columns remain available after
  upgrading. Only legacy Action Required tasks migrate to In progress; their
  request data remains visible as blocker indicators.

## Assumptions

- A task has one primary GitHub PR for this feature; aggregation across several
  PRs is out of scope.
- GitHub polling is the selected synchronization approach. The exact bounded
  polling interval and credential integration are implementation decisions.
- Latest review per reviewer is the agreed aggregation rule. Any outstanding
  latest `CHANGES_REQUESTED` takes precedence over approvals.
- A closed, unmerged PR remains in its current task state and is visibly
  identified as closed/unmerged; the user may manually reopen or move the task.
- Permission/decision requests require explicit signals. Natural-language
  classification is out of scope.
- The design rationale and implementation constraints are recorded in
  [the approved design](../../docs/superpowers/specs/2026-12-01-board-task-workflow-design.md).
