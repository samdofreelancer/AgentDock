# Board Workflow UX Design

## Intent

Make the Kanban board actionable at a glance while making automatic task
transitions understandable. Developers should not need to open every task to
learn whether its session is active, whether a human response is blocking it,
or what state its GitHub PR is in.

## Goals

- Use the selected high-information card layout (mockup option B).
- Show task status separately from linked-session and GitHub PR status.
- Surface Permission/Decision type, pending count, session context, PR state,
  and a recent activity summary on cards where available.
- Show who/what caused a task status change and when; retain a per-task
  timeline of the 20 most recent workflow events in task details.
- Give clear success/failure feedback when starting a session.
- Keep dense boards scannable, responsive, accessible, and compatible with
  existing labels, descriptions, filters, task actions, and custom columns.

## Non-goals

- Redesign the board's overall navigation, filters, drag/drop, or task editor.
- Add full audit-log storage, unlimited event history, exports, or analytics.
- Change workflow transition rules, GitHub polling policy, or request detection
  defined by Spec 001.
- Add multi-PR aggregation or a different task data store.

## Approaches

1. **High-information cards with a detail timeline (chosen):** show distinct
   task, session, and PR labels, blocker counts, and the latest transition on
   each card; put a 20-event activity timeline and full sync details in the
   task pane. This minimizes repeated drill-down while preserving fuller
   context when needed.
2. **Compact cards with detail-only status:** keep cards almost unchanged and
   put all lifecycle/session/PR detail in the task pane. This is less dense but
   makes the board less useful for scanning and triage.

Option B was selected. Timeline retention is limited to the latest 20
workflow events per task. The workflow engine and data fields produced by Spec
001 are prerequisites; this feature specifies how they are presented and
explained, not a second implementation of their transition logic.

## UX behavior

- A card distinguishes **Task: [column]**, **Session: [running/idle/unknown]**,
  and **PR: [draft/review state/merged/closed-unmerged]** using text labels,
  not color alone. Omit a status row when its source is not linked or not yet
  known.
- Action Required cards show the request type (Permission or Decision), a
  count of unresolved requests, a short useful context excerpt, and a clear
  affordance to open the task/request.
- Cards show a concise latest-activity line: event, actor/source, and relative
  time. Long titles, branch names, PR titles, or request excerpts truncate
  without obscuring task controls; full values remain available in task
  details or accessible labels/tooltips.
- Task details show task status and PR status as separately named fields.
  Include last successful sync time and any current/stale sync error.
- Task details show a newest-first workflow timeline capped at 20 events. Each
  entry identifies the action, actor/source (user, agent/session, or GitHub),
  timestamp, and relevant reason/context when available.
- Starting a session reports success only after session creation and linking
  complete; failure displays an actionable error and does not imply the
  session started. Status movement remains governed by Spec 001.
- On narrow board widths, cards may wrap status badges across lines and
  columns remain horizontally scrollable. The task detail pane can expose
  history without requiring inaccessible hover-only interaction.
- Existing filtering, labels, checklist progress, keyboard navigation, focus
  behavior, and custom columns remain usable.

## Constraints and implementation calls

- The current board renders cards through `TaskSummary` in `src/gui/kanban.tsx`
  and workflow/session controls in `src/gui/task-detail.tsx`.
- Spec 001 owns workflow status transitions, session-start state movement,
  pending request records, PR polling and state. Spec 002 depends on those
  fields/events and must remain compatible with their final schema.
- Keep the timeline in the existing shared board data and cap it at 20 events
  per task; newest events replace oldest events.
- Do not infer the actor or reason if the source cannot provide it. Display a
  neutral source label and omit unavailable context rather than inventing it.
- Use existing OpenCode theme tokens and accessible semantics. Status meaning
  must not rely on color alone.

## Builder decisions

- Pick concise labels, icons, relative-time formatting, and truncation limits
  that fit current card widths; expose complete values to assistive technology.
- Define a compact visual style for missing, stale, and unknown session/PR
  states consistent with existing theme patterns.
- Reuse Spec 001's event source where possible; add only the UI metadata needed
  for timeline attribution and presentation.

## References

- [Spec 001: Board Task Workflow](../../../specs/001-board-task-workflow/spec.md)
- [kanban.tsx](../../../src/gui/kanban.tsx)
- [task-detail.tsx](../../../src/gui/task-detail.tsx)
- [kanban.css](../../../src/gui/kanban.css)
- [start-session.ts](../../../src/gui/start-session.ts)
