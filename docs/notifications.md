# Notifications and Unread Counts

> In-app alerts for mentions and task assignment, and unread chat counts.
> Related: [chat.md](chat.md) · [realtime.md](realtime.md) · [database.md](database.md)

---

## What Creates a Notification

| Event | Receiver |
|---|---|
| `@username` in a new chat message | That member |
| A task is created for, or reassigned to, someone | The new assignee |

You are never notified about your own actions. Editing a message does not create new mentions. Deleting a message or task removes its notifications. Notifications of a workspace you left are hidden.

---

## Unread Chat Counts

`WorkspaceMember.lastReadAt` records when you last read a chat. Messages from others after that time are unread. Opening the chat on screen marks it read, along with its mention notifications.

---

## Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/notifications` | Latest 30 |
| `GET` | `/api/notifications/unread` | `{ notifications, chat: { workspaceId: count } }` |
| `POST` | `/api/notifications/:id/read` | Mark one read |
| `POST` | `/api/notifications/read-all` | Mark all read |
| `POST` | `/api/workspaces/:id/messages/read` | Mark a chat read |

The server sends the socket event `notifications:changed` when the counts may have changed, and the website loads them again.

---

## Not Built

Email, browser, or phone push notifications, and notification settings.
