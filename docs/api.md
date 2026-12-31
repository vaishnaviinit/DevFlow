# API Reference

> The conventions every DevFlow endpoint follows, and the endpoints available today.
> Related: [backend.md](backend.md) · [authentication.md](authentication.md) · [workspace.md](workspace.md) · [architecture.md](architecture.md)

---

## Purpose

This document defines how the DevFlow HTTP API behaves: its base path, response format, status codes, and error shape. These conventions are shared by every module, so once you know them you can predict how any endpoint responds. Detailed per-endpoint documentation grows here as modules are built.

---

## Overview

- **Style:** REST over HTTP, with JSON request and response bodies.
- **Base path:** all module routes are mounted under `/api`.
- **Content type:** `application/json`. Request bodies are limited to 1 MB.
- **Authentication:** a Bearer token in the `Authorization` header for protected routes (see [authentication.md](authentication.md)).

> [!IMPORTANT]
> Implemented today: the **authentication**, **workspace**, **project**, and **task** modules, plus a health check. Every endpoint listed under [Planned Endpoints](#planned-endpoints) is not yet implemented.

---

## Response Format

Every response uses one of two shapes, so a client can handle all endpoints the same way.

**Success:**

```json
{
  "success": true,
  "data": { }
}
```

**Error:**

```json
{
  "success": false,
  "message": "A human-readable reason"
}
```

**Validation error** (adds a per-field breakdown):

```json
{
  "success": false,
  "errors": {
    "email": ["A valid email is required"],
    "password": ["Password must be at least 8 characters"]
  }
}
```

The success envelope is produced by the `sendSuccess` helper; error envelopes are produced centrally by the error handler (see [backend.md](backend.md#error-handling)).

---

## Status Codes

| Code | Meaning | When DevFlow uses it |
|---|---|---|
| `200 OK` | Success | Successful login, `/me`, general reads |
| `201 Created` | Resource created | Successful registration |
| `400 Bad Request` | Invalid input | Zod validation failure |
| `401 Unauthorized` | Not authenticated | Missing/invalid token, wrong credentials |
| `403 Forbidden` | Authenticated but not allowed | Not a workspace member, or role too low for the action |
| `404 Not Found` | No such route or resource | Unknown route, missing/soft-deleted record |
| `409 Conflict` | Conflicts with existing state | Duplicate email on register, or user already a member |
| `429 Too Many Requests` | Rate limit exceeded | Too many auth requests |
| `500 Internal Server Error` | Unexpected error | Uncaught/unexpected failure (details hidden) |

---

## Authentication

Protected routes require a header:

```http
Authorization: Bearer <token>
```

Register and login return an access token (`token`) and a `refreshToken`. The access token expires after `JWT_EXPIRES_IN` (default 15 minutes). Call `/api/auth/refresh` to get a new pair without logging in again.

---

## Available Endpoints

### System

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | No | Liveness check. Returns `{ status: "ok" }` |

### Auth — `/api/auth`

#### `POST /api/auth/register`

Create an account and receive a token.

**Request**

```json
{ "name": "Ada Lovelace", "email": "ada@example.com", "password": "a-strong-password" }
```

**Response — 201**

```json
{
  "success": true,
  "data": {
    "user": { "id": "clx...", "name": "Ada Lovelace", "email": "ada@example.com" },
    "token": "eyJhbGciOi...",
    "refreshToken": "9f2c..."
  }
}
```

Errors: `400` invalid input, `409` email already registered.

#### `POST /api/auth/login`

Authenticate and receive a token.

**Request**

```json
{ "email": "ada@example.com", "password": "a-strong-password" }
```

**Response — 200**

```json
{
  "success": true,
  "data": {
    "user": { "id": "clx...", "name": "Ada Lovelace", "email": "ada@example.com" },
    "token": "eyJhbGciOi...",
    "refreshToken": "9f2c..."
  }
}
```

Errors: `400` invalid input, `401` invalid email or password.

#### `GET /api/auth/me`

Return the currently authenticated user. Requires a Bearer token.

**Response — 200**

```json
{
  "success": true,
  "data": {
    "user": { "id": "clx...", "name": "Ada Lovelace", "email": "ada@example.com" }
  }
}
```

Errors: `401` missing/invalid/expired token.

> [!NOTE]
> The user object never includes `passwordHash` or `refreshToken`. See [authentication.md](authentication.md#preventing-password-hash-leakage).

#### `POST /api/auth/refresh`

```json
{ "refreshToken": "9f2c..." }
```

Returns `200` with a new `token` and `refreshToken`. The old refresh token stops working.

Errors: `400` missing field, `401` unknown, used, or expired token, or deactivated account.

#### `POST /api/auth/logout`

Takes the same body and returns `200` with `{ "loggedOut": true }`.

#### Profile and password

| Method | Path | Body |
|---|---|---|
| `PATCH` | `/api/auth/me` | Any of `name`, `bio`, `githubUrl`, `linkedinUrl`. Links must be `http` or `https`; an empty string clears one |
| `POST` | `/api/auth/me/avatar` | Upload a profile photo: a JPEG of at most 300 KB sent as `application/octet-stream`. The website crops it to 256 by 256 first. Replaces the old photo |
| `DELETE` | `/api/auth/me/avatar` | Remove the profile photo |
| `GET` | `/api/avatars/:key` | The photo itself. No login, so an `<img>` can load it; the key is long and random |
| `POST` | `/api/auth/change-password` | `currentPassword`, `newPassword`. Returns new tokens |
| `POST` | `/api/auth/send-verification` | none |
| `POST` | `/api/auth/verify-email` | `token` |
| `POST` | `/api/auth/forgot-password` | `email`. Always `200` |
| `POST` | `/api/auth/reset-password` | `token`, `password` |

A wrong current password, or a bad, used, or expired link token, gives `400`. See [authentication.md](authentication.md#email-verification-and-password-reset).

### Workspaces — `/api/workspaces`

All workspace routes require a Bearer token. Routes with an `:id` are workspace-scoped: the caller must be a member, and some actions require a minimum role. Authorization is enforced by the `authorize(...)` middleware; see [workspace.md](workspace.md) for the full model.

| Method | Path | Min. role | Description |
|---|---|---|---|
| `POST` | `/api/workspaces` | any user | Create a workspace; caller becomes `OWNER` |
| `GET` | `/api/workspaces` | any user | List the workspaces the caller belongs to |
| `GET` | `/api/workspaces/:id` | member | Get one workspace (includes caller's role) |
| `PATCH` | `/api/workspaces/:id` | `OWNER`/`ADMIN` | Rename / update description |
| `DELETE` | `/api/workspaces/:id` | `OWNER` | Soft-delete the workspace |
| `POST` | `/api/workspaces/:id/invite` | `OWNER`/`ADMIN` | Add an existing user by email |
| `GET` | `/api/workspaces/:id/members` | member | List members |
| `PATCH` | `/api/workspaces/:id/members/:memberId` | `OWNER`/`ADMIN` | Change a member's role |
| `DELETE` | `/api/workspaces/:id/members/:memberId` | `OWNER`/`ADMIN` | Remove a member |
| `POST` | `/api/workspaces/:id/leave` | member | Leave the workspace |
| `POST` | `/api/workspaces/:id/transfer-ownership` | `OWNER` | Make another member the owner (`memberId` in body) |

#### `POST /api/workspaces`

**Request**

```json
{ "name": "Alpha Team", "description": "Our workspace" }
```

**Response — 201**

```json
{
  "success": true,
  "data": {
    "workspace": {
      "id": "cmrnij54...",
      "name": "Alpha Team",
      "description": "Our workspace",
      "ownerId": "cmrnij3m...",
      "createdAt": "2026-07-16T12:56:21.397Z",
      "updatedAt": "2026-07-16T12:56:21.397Z",
      "deletedAt": null
    }
  }
}
```

Errors: `400` invalid input, `401` no token.

#### `POST /api/workspaces/:id/invite`

Adds an already-registered user to the workspace by email. No email is sent. `role` defaults to `MEMBER`; only `ADMIN`/`MEMBER` are assignable.

**Request**

```json
{ "email": "member@example.com", "role": "MEMBER" }
```

**Response — 201**

```json
{
  "success": true,
  "data": {
    "member": {
      "id": "cmrnij5s...",
      "role": "MEMBER",
      "joinedAt": "2026-07-16T12:56:22.287Z",
      "user": { "id": "cmrnij4n...", "name": "Member User", "email": "member@example.com", "avatar": null }
    }
  }
}
```

Errors: `400` invalid input, `403` caller is not `OWNER`/`ADMIN`, `404` no user with that email or workspace not found, `409` user already a member.

> [!NOTE]
> A runnable Postman collection covering every workspace endpoint and its error cases lives at `backend/postman/devflow-workspace.postman_collection.json`.

### Projects — `/api/projects`

Projects belong to a workspace. All routes require a Bearer token and workspace membership. On create and list the workspace is named in the request (body/query); on `:id` routes it is derived from the project. Authorization is enforced by the project guards (see [workspace.md](workspace.md#authorization-model) for the shared role model).

| Method | Path | Min. role | Description |
|---|---|---|---|
| `POST` | `/api/projects` | `OWNER`/`ADMIN` | Create a project (`workspaceId` in body) |
| `GET` | `/api/projects?workspaceId=...` | member | List active projects in a workspace |
| `GET` | `/api/projects/:id` | member | Get one project |
| `PATCH` | `/api/projects/:id` | `OWNER`/`ADMIN` | Update title/description/status/color |
| `DELETE` | `/api/projects/:id` | `OWNER`/`ADMIN` | Soft-delete the project |

#### `POST /api/projects`

**Request**

```json
{ "workspaceId": "cmrnju11...", "title": "Roadmap", "description": "Q3 plan", "status": "ACTIVE", "color": "#2D9CDB" }
```

`status` is one of `ACTIVE` (default), `ARCHIVED`, `COMPLETED`. `color` is an optional `#rrggbb` hex value.

**Response — 201**

```json
{
  "success": true,
  "data": {
    "project": {
      "id": "cmrnju1c...",
      "workspaceId": "cmrnju11...",
      "title": "Roadmap",
      "description": "Q3 plan",
      "status": "ACTIVE",
      "color": "#2D9CDB",
      "createdBy": "cmrnjtza...",
      "createdAt": "2026-07-16T13:32:49.359Z",
      "updatedAt": "2026-07-16T13:32:49.359Z",
      "deletedAt": null
    }
  }
}
```

Errors: `400` invalid input or missing `workspaceId`, `403` caller is not `OWNER`/`ADMIN`, `404` workspace not found.

> [!NOTE]
> A runnable Postman collection for the project module lives at `backend/postman/devflow-project.postman_collection.json`.

### Tasks — `/api/tasks`

Tasks belong to a project. All routes require a Bearer token and membership of the project's workspace. See [task.md](task.md) for the full model.

| Method | Path | Min. role | Description |
|---|---|---|---|
| `POST` | `/api/tasks` | member | Create a task (`projectId` in body) |
| `GET` | `/api/tasks?projectId=...` | member | List tasks in a project |
| `GET` | `/api/tasks/:id` | member | Get one task |
| `PATCH` | `/api/tasks/:id` | member | Update fields; `null` clears `description`, `assigneeId`, or `dueDate` |
| `DELETE` | `/api/tasks/:id` | `OWNER`/`ADMIN` | Soft-delete the task |

#### `POST /api/tasks`

**Request** (only `projectId` and `title` are required)

```json
{ "projectId": "cmy5...", "title": "Build login screen", "priority": "HIGH", "assigneeId": "cmy5...", "dueDate": "2027-01-15" }
```

**Response — 201**

```json
{
  "success": true,
  "data": {
    "task": {
      "id": "cmy5...",
      "projectId": "cmy5...",
      "title": "Build login screen",
      "description": null,
      "status": "TODO",
      "priority": "HIGH",
      "assigneeId": "cmy5...",
      "dueDate": "2027-01-15T00:00:00.000Z",
      "createdBy": "cmy5...",
      "createdAt": "2026-12-27T06:00:00.000Z",
      "updatedAt": "2026-12-27T06:00:00.000Z",
      "deletedAt": null
    }
  }
}
```

Errors: `400` invalid input or assignee not in the workspace, `403` not a member, `404` project not found.

---

### Invites

Invite links let someone join a workspace with a code. See [workspace.md](workspace.md#invite-links).

| Method | Path | Who | Description |
|---|---|---|---|
| `POST` | `/api/workspaces/:id/invites` | `OWNER`/`ADMIN` | Create a link. Body: `role` (`MEMBER` default, `ADMIN` by owner only), `maxUses` (1-100, default 10) |
| `GET` | `/api/workspaces/:id/invites` | `OWNER`/`ADMIN` | List links that can still be used |
| `DELETE` | `/api/workspaces/:id/invites/:inviteId` | `OWNER`/`ADMIN` | Cancel a link |
| `GET` | `/api/invites/:code` | any user | Show the workspace and role behind a code |
| `POST` | `/api/invites/:code/accept` | any user | Join the workspace |

The create response is `{ "invite": { ... }, "code": "K7QM-2XPD-9RTA" }`. The code is returned only once. A wrong, expired, cancelled, or used-up code gives `404`. The `/api/invites` routes are limited to 50 requests per 15 minutes.

---

### Chat

`GET /api/workspaces/:id/messages?before=<id>` returns message history to members. Sending, editing, deleting, typing, and presence use Socket.IO events; see [chat.md](chat.md).

Private messages between two members are under `/api/workspaces/:id/direct`; see [chat.md](chat.md#direct-messages).

`POST /api/auth/register` accepts an optional `username`, `PATCH /api/auth/me` can change it, and `POST /api/workspaces/:id/invite` accepts either `email` or `username`.

---

## Planned Endpoints

These reflect the [roadmap](roadmap.md) and are not implemented. Paths are indicative and may change.

| Area | Example endpoints |
|---|---|
| Chat | `GET /api/workspaces/:id/messages` (plus Socket.IO events) |
| Notifications | `GET /api/notifications`, `PATCH /api/notifications/:id/read` |
| GitHub | `GET /api/github/repos`, `POST /api/github/connect` |

---

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Response shape | One `{ success, data }` envelope | Clients handle every endpoint uniformly |
| Errors | Central handler, safe messages | Consistent, no leaked internals |
| Validation errors | Per-field `errors` object | Clients can show messages next to fields |
| Auth transport | Bearer token header | Standard, stateless |
| Versioning | Not yet | Add `/api/v1` only when a breaking change is needed |

---

## Best Practices

- Return `sendSuccess(res, data, status)` from controllers rather than building responses by hand.
- Use the correct status code; do not return `200` with an error inside.
- Throw an `AppError` for expected failures so the response shape stays consistent.
- Keep endpoint documentation in this file up to date as modules ship.

---

## Developer Notes

- There is no API versioning yet. If a breaking change is unavoidable before clients depend on the API, introduce `/api/v1`.
- Realtime features (chat, whiteboard) will use Socket.IO events rather than REST; those will be documented separately once built.
- A machine-readable OpenAPI specification is a planned improvement (see [future-features.md](future-features.md)).

---

_Next: [folder-structure.md](folder-structure.md) — the repository layout in detail._
