# Task Module

> Tasks belong to a project and are the cards on the Kanban board.
> Related: [project.md](project.md) · [workspace.md](workspace.md) · [database.md](database.md) · [api.md](api.md)

---

## Purpose

This document describes the task module: what a task is, who may do what with it, how a request is checked, and the decisions behind the design. It assumes you have read [project.md](project.md).

---

## Overview

A **task** is one unit of work inside a project. A project belongs to a workspace, so the chain is:

```text
Workspace -> Project -> Task
```

| Field | Type | Notes |
|---|---|---|
| `title` | string | 2–200 characters, required |
| `description` | string? | up to 5000 characters |
| `status` | enum | `TODO` (default), `IN_PROGRESS`, `REVIEW`, `DONE` |
| `priority` | enum | `LOW`, `MEDIUM` (default), `HIGH` |
| `assigneeId` | string? | user id; must be a member of the workspace |
| `dueDate` | datetime? | sent as `2026-12-31` or `2026-12-31T18:00:00Z` |
| `createdBy` | string | user id, taken from the token |
| `projectId` | string | owning project; cannot be changed |
| `deletedAt` | datetime? | soft-delete marker |

The four status values are the columns of the board.

---

## Endpoints

All routes require a Bearer token and membership of the workspace that owns the project.

| Method | Path | Who | Description |
|---|---|---|---|
| `POST` | `/api/tasks` | any member | Create a task (`projectId` in body) |
| `GET` | `/api/tasks?projectId=...` | any member | List a project's tasks, newest first |
| `GET` | `/api/tasks/:id` | any member | Get one task |
| `PATCH` | `/api/tasks/:id` | any member | Change any field except `projectId` |
| `DELETE` | `/api/tasks/:id` | `OWNER`/`ADMIN` | Soft-delete a task |

Request and response examples are in [api.md](api.md#tasks--apitasks).

### Updating and clearing fields

In a `PATCH` request:

- A field you leave out is not changed.
- `null` clears `description`, `assigneeId`, or `dueDate`.
- At least one field must be sent.

---

## How a Request Is Checked

A task does not store its workspace, so the guards in `task.middleware.ts` work it out before the controller runs.

```mermaid
flowchart TD
    A["authenticate"] --> B{"Route has a task id?"}
    B -->|No: create, list| C["authorizeProjectScope<br/>projectId from body or query"]
    B -->|Yes| D["authorizeTask<br/>load task, take its projectId"]
    C --> E["Load project, then loadMembership(workspaceId, user)"]
    D --> E
    E --> F["Controller -> Service -> Prisma"]
```

| File | Responsibility |
|---|---|
| `task.routes.ts` | Endpoints and their middleware |
| `task.middleware.ts` | Access guards and the `TaskRequest` type |
| `task.controller.ts` | Thin request handlers |
| `task.service.ts` | Database work and the assignee rule |
| `task.validation.ts` | Zod schemas and types |

Errors: `400` invalid input or assignee outside the workspace, `401` no token, `403` not a member or role too low, `404` task, project, or workspace missing or deleted.

---

## Business Rules

- The assignee must belong to the workspace.
- When a member is removed from a workspace, or leaves it, their tasks in that workspace become unassigned.
- Deleting a task, its project, or its workspace hides the task. No rows are erased.

---

## Card Order

Each task has a `position` inside its column; the list comes back in that order.
A new task, or one moved to another column by editing it, goes to the top.
`POST /api/tasks/:id/move` with `{ "status": "...", "beforeId": "..." }` places a
card above another one, or at the bottom when `beforeId` is null.

---

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Who can create and update | Any member | Moving cards is everyday work for the whole team |
| Who can delete | `OWNER`/`ADMIN` | Deletion removes work from everyone's view |
| List route | `/api/tasks?projectId=` | Same style as `/api/projects?workspaceId=` |
| Status changes | Any status to any status | No fixed workflow until a team needs one |

---

## Current Limits

- The list has no paging or filtering. The board groups tasks by `status` on the client.

---

## Testing

The Postman collection covers normal use, permissions, and error cases. With the server running:

```bash
npx newman run backend/postman/devflow-task.postman_collection.json
```
