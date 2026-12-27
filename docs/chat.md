# Chat Module

> Real-time team chat: one channel per workspace.
> Related: [realtime.md](realtime.md) · [workspace.md](workspace.md) · [database.md](database.md)

---

## Features

- Messages arrive instantly, with history loaded 30 at a time.
- Online status and typing indicator.
- `@username` mentions are highlighted.
- Authors can edit and delete their messages. Owners and admins can delete any message.

Images, documents, and voice notes are described in [files.md](files.md), and unread counts in [notifications.md](notifications.md).

Not built: direct messages and extra channels.

---

## History (HTTP)

`GET /api/workspaces/:id/messages?before=<messageId>` returns `{ messages, hasMore }`, oldest first. Members only. Deleted messages are returned with an empty `body` and a `deletedAt` value.

---

## Socket Events

Every client event is answered with `{ "ok": true, "data": ... }` or `{ "ok": false, "message": "..." }`.

| Client sends | Payload |
|---|---|
| `chat:send` | `workspaceId`, `clientId`, `body` (1 to 2000 characters) |
| `chat:edit` | `messageId`, `body` |
| `chat:delete` | `messageId` |
| `chat:typing` | `workspaceId`, `isTyping` |
| `presence:get` | `workspaceId` |

| Server sends | Payload |
|---|---|
| `chat:message` | The new message |
| `chat:updated` | The edited or deleted message |
| `chat:typing` | `workspaceId`, `userId`, `isTyping` |
| `presence` | `workspaceId`, `userIds` online |

---

## Rules

- Membership is checked in the database on every event, and recipients are read from the database for every message. A removed member receives nothing further.
- `clientId` is created by the sender. Sending the same one again returns the saved message, so a retry never creates a duplicate.
- Each user can send 10 messages per 10 seconds.
- Message text is displayed as plain text, never as HTML.
- The rate limit and presence are held in one server's memory. Several instances would need Redis.

---

## Usernames

Every user has a unique `username`: 3 to 20 lowercase letters, numbers, or `_`, starting with a letter. It can be chosen at registration (generated from the name if omitted), changed on the profile page, used to invite someone, and mentioned in chat. Accounts created before usernames existed received one during migration.

---

## Code

| File | Responsibility |
|---|---|
| `backend/src/modules/chat/chat.socket.ts` | Socket events, presence, rate limit |
| `backend/src/modules/chat/chat.service.ts` | Permissions and database work |
| `frontend/src/components/chat/use-chat.ts` | Client chat state |
| `frontend/src/components/chat/chat.tsx` | Chat screen |
