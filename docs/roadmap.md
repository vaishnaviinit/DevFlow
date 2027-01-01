# Roadmap

> What is built, what is being built next, and what comes later.
> Related: [future-features.md](future-features.md) · [vision.md](vision.md) · [README](../README.md#project-status)

---

## Purpose

This document tracks the direction of DevFlow at a glance. Implemented today: authentication and the workspace, project, and task modules. Detailed descriptions of planned features are in [future-features.md](future-features.md).

> [!NOTE]
> Checked items are done. Unchecked items are planned and not yet built. The order within each stage is a guide, not a contract.

---

## Current

Done and working today.

- [x] Backend and frontend project scaffolding
- [x] Frontend: login, registration, and dashboard
- [x] Frontend: task board with create, edit, move, and delete
- [x] Frontend: invite members, change roles, and remove members
- [x] Invite links and codes (backend and frontend)
- [x] Task search and filtering
- [x] Live updates over Socket.IO
- [x] Usernames
- [x] Workspace chat with presence, typing, mentions, edit, and delete
- [x] In-app notifications and unread counts
- [x] Image, document, and voice note sharing
- [x] Collaborative whiteboard with live editing
- [x] GitHub integration: repository linking, pull requests, issues, commits, and tasks from them
- [x] AI assistant with document search ([ai-assistant.md](ai-assistant.md))
- [x] Sign in with Google or GitHub, sessions on several devices, and email invitations
- [x] Card ordering, project activity, view-only whiteboards, notification emails, and cleanup of unsent files
- [x] Edit, delete, leave, and ownership transfer screens
- [x] Profile page, password change, email verification, and password reset
- [x] PostgreSQL and Prisma set up with migrations
- [x] Data models: `User`, `Workspace`, `WorkspaceMember`
- [x] Authentication: registration, login, JWT, protected `/me`
- [x] Password hashing (bcrypt), input validation (Zod)
- [x] Security baseline: Helmet, CORS, rate limiting on auth
- [x] Fail-fast environment validation
- [x] Central error handling and a standard response format
- [x] Documentation set (this `docs/` folder)
- [x] Role-based access control (`authorize()` middleware, workspace-scoped)
- [x] Workspace module: create, update, soft-delete, invite members, manage roles, leave
- [x] Project module: create, list, get, update, soft-delete (workspace-scoped, RBAC)
- [x] Task module: status, priority, assignee, and due date (workspace-scoped, RBAC)
- [x] Refresh tokens with rotation, and logout
- [x] Workspace ownership transfer
- [x] Postman collections for the auth, workspace, project, and task modules

---

## Next

The immediate focus: build the remaining core collaboration features and complete authentication.


---

## Future

Bigger features that build on the core.

- [x] Direct messages
- [ ] Redis for caching, shared rate limiting, and socket scaling
- [x] Whiteboard comments and grouping
- [x] GitHub webhooks
- [x] Push notifications, on computers and phones
- [x] Chat channels and group conversations
- [x] Whiteboard voting, timer, rotation, and minimap
- [x] Virus scanning and a storage limit per workspace
- [x] GitHub issues created, closed, and reopened from tasks
- [ ] Background workers for email, GitHub sync, and notifications

---

## Long Term

Larger efforts, taken on after the core platform is solid.

- [x] AI assistant: suggest new and changed tasks, saved after you confirm
- [x] AI assistant: OCR for images and scanned PDFs, read in the background
- [ ] AI assistant: background indexing of everything else
- [ ] Video meetings (WebRTC)
- [x] Object storage for file uploads
- [ ] Horizontal scaling: multiple instances, read replicas, queues
- [ ] Automated tests and a CI pipeline
- [ ] Containerised deployment (Docker) and staging environment

---

## How This Maps to the Architecture

The order above follows the scaling and design plan rather than jumping ahead:

- Core modules (workspace, project, task) come before realtime, because they define the data that realtime updates.
- Redis arrives alongside the first feature that truly needs shared state (chat/presence), not before.
- The AI service is deliberately last and separate, because it is a different language and runtime (see [architecture.md](architecture.md#future-microservices)).

---

## Developer Notes

- This roadmap is a living document; update it as items move between stages.
- The next items are automated tests and deployment.
- For the reasoning and detail behind each planned item, see [future-features.md](future-features.md).

---

_Next: [future-features.md](future-features.md) — planned features in depth._
