# Action Required Inbox Spec Update Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Align Specs 001 and 002 with the approved inbox-plus-card-badge design for pending Permission/Decision requests.

**Architecture:** Keep Action Required as a blocker overlay on a task's existing progress column, not as a Kanban column. Update the workflow spec and its plan/checklists, then specify the inbox UI in the UX spec and update its traceability artifacts.

**Tech Stack:** Markdown specifications and plans; YAML traceability checkpoints.

**Spec:** [Spec 001](../../specs/001-board-task-workflow/spec.md), [Spec 002](../../specs/002-board-workflow-ux/spec.md), [workflow design](../specs/2026-12-01-board-task-workflow-design.md), [UX design](../specs/2026-12-01-board-workflow-ux-design.md)

## Global Constraints

- Do not add a dedicated Action Required board column.
- Keep the task in its current progress stage while requests are pending and after they are resolved.
- Show pending requests in an inbox and indicate affected tasks with an Action Required badge/count.
- Preserve existing requirement IDs unless a new UX requirement is needed for inbox behavior.
- Keep plan task lists and traceability checkpoints consistent with their specs.

## Review Focus

- Multiple pending requests across tasks or linked sessions must appear as distinct inbox items and keep their affected tasks visibly marked.
- Partial resolution must leave the blocker active until all requests for that task are resolved.
- Resolving the last request must clear the blocker without changing the task's progress column.
- Existing custom columns and legacy task positions must not be reinterpreted as Action Required.
- Inbox requirements must map to plan items and executable tasks in Spec 002.

---

### Task 1: Recast Action Required in Spec 001 as a blocker overlay

**Files:**
- Modify: `specs/001-board-task-workflow/spec.md`
- Modify: `specs/001-board-task-workflow/plan.md`
- Modify: `specs/001-board-task-workflow/tasks.md`
- Modify: `specs/001-board-task-workflow/checkpoints/spec-to-plan.yaml`
- Modify: `specs/001-board-task-workflow/checkpoints/plan-to-tasks.yaml`
- Reference: `docs/superpowers/specs/2026-12-01-board-task-workflow-design.md`

**Interfaces:**
- Consumes: Approved workflow design defining inbox, card badge/count, and stage preservation.
- Produces: Spec and implementation plan where only progress stages are columns; pending requests are an overlay and resolution preserves the current stage.

- [ ] **Step 1: Update requirements and acceptance scenarios**

Remove Action Required from the default-column requirement. Update the request user story, edge cases, functional requirements, success criteria, and entities to specify an explicit request blocker that preserves the task's progress stage until all requests are resolved.

- [ ] **Step 2: Update workflow plan and execution checklist**

Revise schema, transition, request UI/tool, migration, and testing descriptions to cover inbox request records and task blocker indicators without a dedicated column. Keep REQ IDs and task IDs stable where possible.

- [ ] **Step 3: Reconcile Spec 001 checkpoints**

Update descriptions and mappings to reflect the revised semantics, then verify every Spec 001 requirement remains covered and every planned task is mapped.

### Task 2: Specify the Action Required inbox in Spec 002

**Files:**
- Modify: `specs/002-board-workflow-ux/spec.md`
- Modify: `specs/002-board-workflow-ux/plan.md`
- Modify: `specs/002-board-workflow-ux/tasks.md`
- Modify: `specs/002-board-workflow-ux/checkpoints/spec-to-plan.yaml`
- Modify: `specs/002-board-workflow-ux/checkpoints/plan-to-tasks.yaml`
- Reference: `docs/superpowers/specs/2026-12-01-board-workflow-ux-design.md`

**Interfaces:**
- Consumes: Spec 001 pending-request and blocker data; approved UX design for inbox and card badge behavior.
- Produces: A new explicit UX requirement for opening an inbox of individual pending requests and navigating from an item to its task/request.

- [ ] **Step 1: Add inbox acceptance criteria and requirement**

Specify the inbox affordance and total pending count; list individual Permission/Decision requests grouped by task/session; selecting an item opens the relevant task/request. Keep the affected task in its current progress column and show its pending count on the card.

- [ ] **Step 2: Map the inbox requirement to implementation tasks**

Update the request triage plan item, task descriptions, requirement mapping, and both Spec 002 checkpoints. Add a task only if current tasks do not explicitly implement and validate the inbox list/navigation behavior.

- [ ] **Step 3: Reconcile Spec 002 coverage**

Verify every requirement, including the new inbox requirement, maps to plan items and tasks; ensure inline plan tasks match `tasks.md`.

### Task 3: Validate cross-spec consistency

**Files:**
- Verify: `specs/001-board-task-workflow/`
- Verify: `specs/002-board-workflow-ux/`
- Verify: `docs/superpowers/specs/2026-12-01-board-task-workflow-design.md`
- Verify: `docs/superpowers/specs/2026-12-01-board-workflow-ux-design.md`

**Interfaces:**
- Consumes: Updated specs, plans, checklists, checkpoints, and approved design docs.
- Produces: Consistent Action Required semantics and valid traceability artifacts.

- [ ] **Step 1: Check terminology and stage behavior**

Confirm no normative requirement or task describes Action Required as a dedicated board column or says request resolution always returns a task to In progress.

- [ ] **Step 2: Validate traceability and formatting**

Parse all four Spec 001/002 checkpoint YAML files; confirm requirement-to-plan coverage, plan-to-task coverage, matching inline/separate task lists, and clean whitespace.

- [ ] **Step 3: Report documentation validation**

Provide the revised requirement and task counts and report that no source-code tests were run because this is a documentation-only change.
