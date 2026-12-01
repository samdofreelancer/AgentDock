# Research: Board Workflow UX

**Date**: 2026-12-01
**Source**: Repository inspection, Spec 001, and approved UX design.

## Current Architecture

- `src/gui/kanban.tsx` renders the board and task cards. `TaskSummary` currently
  shows project, description excerpt, labels, checklist progress, linked
  session count, and update date.
- `src/gui/task-detail.tsx` shows task status, description, linked sessions,
  model selection, and session actions. Its linked-session copy currently says
  task status stays manual; that copy will need to align with Spec 001 once its
  workflow transitions exist.
- `src/gui/kanban.css` scopes styles to the plugin and uses OpenCode theme
  tokens. Columns already scroll horizontally; task cards have flexible
  content and a footer.
- `src/gui/start-session.ts` creates and links a session, then sends the task
  prompt. Errors are surfaced by `sessionStarter`; a prompt-send failure can
  happen after the session is already created and linked.
- The current task schema has no workflow activity timeline or structured
  transition provenance. Spec 001 is expected to add workflow data and
  lifecycle behavior.
- `docs/development.md` documents the current board UI and Desktop smoke
  checks. The project uses TypeScript, SolidJS, Effect Schema, Bun, and
  `node:test`.

## Decisions

### Card information hierarchy

- **Decision**: Adopt the user-selected high-information card layout (visual
  option B), showing task/session/PR status separately, pending request
  summaries, and latest activity.
- **Rationale**: The user chose information-at-a-glance over compact cards
  with detail-only status.
- **Alternative considered**: Compact cards with lifecycle state only in task
  details; rejected because it requires repeated drill-down.

### Activity timeline

- **Decision**: Display the newest-first 20 workflow events per task and
  discard older events when the cap is exceeded.
- **Rationale**: This preserves useful recent context without unbounded growth
  in the global board store.
- **Alternative considered**: Retain every event indefinitely; rejected due
  to unbounded persisted board data growth.

### Spec boundary

- **Decision**: Depend on Spec 001's workflow state and transition rules.
  Spec 002 owns presentation, attribution display, the 20-entry activity
  retention needed for the UX, and session-start feedback.
- **Rationale**: Keeps the two specifications composable and avoids
  redefining workflow state logic.

## Constraints

- Do not describe unknown session state as idle or stale PR state as current.
- Keep task column, session state, PR lifecycle, and PR sync health distinct.
- Do not invent event actors or reasons; neutral labels/omission are preferred.
- Preserve existing board filters, keyboard/focus behavior, drag/drop, and
  custom columns.
- No constitution, topology, or separate architecture artifact is present.
