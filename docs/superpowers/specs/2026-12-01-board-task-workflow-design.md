# OpenCode Board Task Workflow Design

## Intent

Give tasks on the OpenCode Desktop board a clear, reliable lifecycle from
starting work through review and merge. Surface sessions blocked on a human
response, and use the linked GitHub pull request as the source of truth for
review and merge outcomes.

## Goals

- Add the `Waiting Merge` workflow state and represent pending human requests
  as an Action Required blocker indicator, not a board column.
- Move a task to `In progress` when its board-started session is successfully
  created and linked.
- Distinguish pending human requests as `Permission` or `Decision`, and return
  the task to its existing progress stage when all requests are resolved.
- Track a linked GitHub pull request: review requested moves a task to
  `In progress`, approval moves it to `Waiting Merge`, and merge moves it to
  `Done`.
- Allow a completed task to be reopened into `Open`.
- Keep task/session links and existing board data intact.

## Non-goals

- Add a hosted webhook receiver or require users to deploy infrastructure.
- Infer a permission or decision request from arbitrary session text.
- Replace OpenCode's permission and question flows or GitHub's review UI.
- Build general-purpose workflow automation or configurable state machines.

## Anti-goals

- Do not silently lose tasks, sessions, or task metadata during migration.
- Do not mark a task `Done` merely because its session finished or its PR was
  closed without merging.
- Do not treat ordinary PR comments as approval or a request for changes.

## Approaches

1. **Poll linked GitHub pull requests (recommended):** associate a task with a
   GitHub PR URL and periodically refresh its review/merge state. This fits a
   desktop plugin without requiring a publicly reachable service. It must
   account for API limits and authenticated access to private repositories.
2. **GitHub webhooks:** receive PR events immediately. This adds a hosted,
   reachable receiver and configuration that the current desktop plugin does
   not have.
3. **Manual status changes:** users or agents move tasks based on GitHub. This
   avoids API integration but cannot reliably move a task to `Done` when its PR
   is merged.

Polling is selected. The board remains usable if GitHub cannot be reached;
show the sync failure and retain the last known PR state rather than
misrepresenting it as current.

## Workflow

```text
Open --start session--> In progress --ready for review / PR opened--> Review
                              |                                       |
                              | pending request (inbox + badge)      | changes requested
                              | progress column is preserved          +----> In progress
                              |                                       |
                              +-- resolve request; resume same stage --+

Review --PR approved--> Waiting Merge --PR merged--> Done --reopen--> Open
```

Pending requests are an overlay on the task's progress stage, not a workflow
column:

```text
Any progress stage --explicit request--> same stage + Action Required badge
same stage + pending request --all requests resolved--> same stage
```

- Starting a task session moves `Open` to `In progress` only after session
  creation and task linking succeed. A failed launch leaves the task where it
  was.
- A task with an explicit permission/decision request from a linked session
  keeps its current progress column and gains a pending-request blocker state.
  Store the request kind and pending prompt/context on the task. If several
  linked sessions have pending requests, keep the blocker active until all are
  resolved. Resolution clears the blocker and resumes the task at its existing
  progress stage; it does not force a move to `In progress`.
- A task enters `Review` when the user or agent marks it ready for review, or
  when its linked PR is opened and ready for review.
- A draft PR does not move a task to `Review`; it does so once marked ready for
  review.
- Summarize GitHub reviews using the latest submitted review from each
  reviewer. If any latest review is `CHANGES_REQUESTED`, move `Review` to
  `In progress`. If there are no outstanding `CHANGES_REQUESTED` reviews and
  at least one latest review is `APPROVED`, move `Review` to `Waiting Merge`.
- A merged linked PR moves the task to `Done`. An unmerged closed PR does not.
- Reopening a `Done` task moves it to `Open` and retains its links and history.
- GitHub synchronization is idempotent. It must not move unrelated/custom
  statuses backward. A manual task move must not be undone by polling an
  unchanged PR state; apply a GitHub-driven transition only after a new relevant
  PR state change. A failed or stale refresh must not overwrite newer task
  changes.

## Workflow data and UI

- **Dedicated column:** easy to notice, but uses scarce horizontal board space
  and groups tasks rather than individual requests.
- **Inbox only:** keeps the board narrow and makes each request actionable,
  but can hide which task is blocked while scanning the board.
- **Inbox plus card badge (selected):** do not add an `Action Required` board
  column. Keep the existing progress columns and surface pending requests in a
  dedicated inbox affordance with a total unresolved-request badge. Show an
  Action Required badge/count on each affected task card. The inbox lists
  individual Permission/Decision requests, grouped by task/session; selecting
  one opens the relevant task/request. This keeps the board compact while
  preserving blocker visibility on affected tasks.
- Add an explicit GitHub PR link/reference to the task rather than extracting
  identity from arbitrary Markdown text.
- Show the linked PR and last successful sync time/state in task details.
- Show a clear pending-response indicator and unresolved count on affected
  task cards regardless of their progress column. Preserve request and
  response context in task history.
- Keep manual movement available for recovery, subject to the workflow rules
  and GitHub's latest known state.

## Constraints and implementation calls

- The current board uses a shared persisted schema, default columns
  `Open`/`In progress`/`Review`/`Done`, dynamic columns, and explicit manual
  moves. Session links are supported, but GitHub PRs are not structured task
  data today.
- The current session launcher does not move a task when it starts a session.
  Running state is displayed from linked session status; permission and
  decision requests are not currently represented on the board.
- Preserve existing cards, custom columns, session links, and task ordering
  during schema evolution. Existing tasks retain their current state; add only
  the `Waiting Merge` workflow column, not an `Action Required` column.
- Start with one primary GitHub PR per task. Multiple-PR aggregation can be
  added later if real workflows require it.
- The latest review per reviewer determines current review state; an active
  latest `CHANGES_REQUESTED` takes precedence over approvals. An approval moves
  the task toward merge only after all such requests are cleared.
- Draft PRs remain outside `Review` until marked ready. A PR closed without
  merge keeps the task in its current state and shows the closed/unmerged state;
  the user can then reopen or manually move the task.
- A manual move is authoritative until the linked PR has a new relevant state
  change; routine polling of an unchanged PR must not undo the manual move.
- Do not store GitHub credentials in board task data. The implementation must
  use an approved existing authenticated GitHub credential source for private
  repositories; if unavailable, report the limitation and continue to support
  publicly readable PRs where possible.
- Use an explicit signal for permission/decision requests; do not use
  best-effort natural-language classification.
- Use periodic polling with a bounded refresh interval and avoid polling every
  task on every render. The exact interval and credential integration are
  implementation details to validate against available OpenCode/GitHub APIs.

## Builder decisions

- Expose a sync error and last-updated time without blocking manual board use.
- If an OpenCode permission/decision event is unavailable to the plugin, add an
  explicit agent/UI action to record a typed pending request and show it in the
  inbox; do not infer it from text. The action must not move the task to a
  separate progress column.

## References

- [kanban-model.ts](../../../src/gui/kanban-model.ts)
- [kanban-storage.ts](../../../src/gui/kanban-storage.ts)
- [kanban.tsx](../../../src/gui/kanban.tsx)
- [start-session.ts](../../../src/gui/start-session.ts)
- [task-detail.tsx](../../../src/gui/task-detail.tsx)
- [board-tools.ts](../../../src/board-tools.ts)
- [kanban.test.mjs](../../../tests/kanban.test.mjs)
