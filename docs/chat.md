# Chat Module

> Real-time team chat with channels and group conversations, and private messages between two members.
> Related: [realtime.md](realtime.md) · [workspace.md](workspace.md) · [database.md](database.md)

---

## Features

- Messages arrive instantly, with history loaded 30 at a time.
- Online status and typing indicator.
- `@username` mentions are highlighted.
- Authors can edit and delete their messages. Owners and admins can delete any message.

Images, documents, and voice notes are described in [files.md](files.md), and unread counts in [notifications.md](notifications.md).

---

## Channels and Group Conversations

Every workspace has the **General** chat. Members can add two other kinds from the list beside the chat.

| | Channel | Group conversation |
|---|---|---|
| Who can read and write | Every workspace member | Only the people in it |
| Who can create | Any member | Any member, with at least one other person |
| Rename | Creator, owner, or admin | Anyone in the group |
| Add people | Not needed | Anyone in the group |
| Remove people | Not possible | The creator; everyone can leave |
| Delete | Creator, owner, or admin | The creator |

Owners and admins have no access to a group they are not in. A group's messages and files are also hidden from file downloads, mention notifications, unread counts, and the AI assistant. The assistant does read public channels.

- People added to a group can read its earlier messages.
- Deleting a channel or group removes its messages, files, and notifications. A group with nobody left is deleted.
- A person who is removed from the workspace is removed from all its groups.
- Channel names are unique, and `General` is reserved. Group names are not checked, so that an error cannot reveal that a hidden group exists.
- A mention in a group notifies only people who are in it.

Each screen has its own address: `/dashboard/chat/<workspace id>/<channel id>`.

| Method | Path under `/api/workspaces/:id/channels` | Body |
|---|---|---|
| `GET` | `/` | |
| `POST` | `/` | `name`, `isPrivate`, `memberIds` |
| `PATCH` | `/:channelId` | `name` |
| `DELETE` | `/:channelId` | |
| `POST` | `/:channelId/members` | `userIds` |
| `DELETE` | `/:channelId/members/:userId` | |

---

## History (HTTP)

`GET /api/workspaces/:id/messages?channel=<channelId>&before=<messageId>` returns `{ messages, hasMore }`, oldest first. Without `channel` it means General. Members only. Deleted messages are returned with an empty `body` and a `deletedAt` value.

---

## Socket Events

Every client event is answered with `{ "ok": true, "data": ... }` or `{ "ok": false, "message": "..." }`.

| Client sends | Payload |
|---|---|
| `chat:send` | `workspaceId`, `channelId` (`null` for General), `clientId`, `body` (1 to 2000 characters) |
| `chat:edit` | `messageId`, `body` |
| `chat:delete` | `messageId` |
| `chat:typing` | `workspaceId`, `channelId`, `isTyping` |
| `presence:get` | `workspaceId` |

| Server sends | Payload |
|---|---|
| `chat:message` | The new message |
| `chat:updated` | The edited or deleted message |
| `chat:typing` | `workspaceId`, `channelId`, `userId`, `isTyping` |
| `presence` | `workspaceId`, `userIds` online |

---

## Rules

- Membership is checked in the database on every event, and recipients are read from the database for every message. A removed member receives nothing further.
- `clientId` is created by the sender. Sending the same one again returns the saved message, so a retry never creates a duplicate.
- Each user can send 10 messages per 10 seconds.
- Message text is displayed as plain text, never as HTML.
- The rate limit and presence are held in one server's memory. Several instances would need Redis.

---

## Direct Messages

Any two members of a workspace can write to each other privately. The screen is at `/dashboard/messages/<workspace id>`, opened from the dashboard or from the message icon next to a name in the team chat. It supports files, voice notes, editing, deleting, unread counts, and online status.

### Privacy

- Only the sender and the recipient can read a conversation and its files. Owners and admins have no access and cannot delete another person's message.
- Private messages are stored in their own table (`DirectMessage`). Team chat history, team unread counts, mention notifications, and the AI assistant do not read that table.
- Live events are sent only to the two people.
- Database administrators can read the stored text, because messages are not end-to-end encrypted.

### Endpoints

All paths start with `/api/workspaces/:id/direct` and require membership.

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | Other members, each with their unread count and last message |
| `GET` | `/:userId?before=<messageId>` | History with one person, 30 at a time |
| `POST` | `/:userId` | Send. Body: `clientId`, `body`, `attachmentIds`. 10 per 10 seconds |
| `POST` | `/:userId/read` | Mark that person's messages as read |
| `PATCH` | `/messages/:messageId` | Edit your own message. Body: `body` |
| `DELETE` | `/messages/:messageId` | Delete your own message and its files |

The server sends `dm:message` (new) and `dm:updated` (edited or deleted) over Socket.IO.

A person who leaves the workspace can no longer open the conversation. The other person can still read it through the API, but the screen lists current members only, and no new messages can be sent to someone who has left. Direct messages do not create bell notifications or emails, and there is no typing indicator.

---

## Usernames

Every user has a unique `username`: 3 to 20 lowercase letters, numbers, or `_`, starting with a letter. It can be chosen at registration (generated from the name if omitted), changed on the profile page, used to invite someone, and mentioned in chat. Accounts created before usernames existed received one during migration.

---

## Code

| File | Responsibility |
|---|---|
| `backend/src/modules/chat/chat.socket.ts` | Socket events, presence, rate limit |
| `backend/src/modules/chat/chat.service.ts` | Permissions and database work |
| `backend/src/modules/chat/channel.service.ts` | Channels, groups, and who may see them |
| `frontend/src/components/chat/use-chat.ts` | Client chat state |
| `frontend/src/components/chat/chat.tsx` | Chat screen |
| `backend/src/modules/direct/direct.service.ts` | Private messages and their permissions |
| `frontend/src/components/direct/` | Direct messages screen |
