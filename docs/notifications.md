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
| `GET` | `/api/notifications/unread` | `{ notifications, chat: { workspaceId: count }, direct: { workspaceId: count } }` |
| `POST` | `/api/notifications/:id/read` | Mark one read |
| `POST` | `/api/notifications/read-all` | Mark all read |
| `POST` | `/api/workspaces/:id/messages/read` | Mark a chat read |

The server sends the socket event `notifications:changed` when the counts may have changed, and the website loads them again.

---

## Email

A mention or a newly assigned task also sends an email, when:

- the person has confirmed their email address,
- they have not turned emails off on their profile page, and
- no email of the same kind, for the same workspace, was sent to them in the last ten minutes.

The ten-minute limit is kept in memory, so it resets when the backend restarts.
Email needs `SMTP_URL`; without it, messages are printed in the terminal during
development.

---

## Push Notifications

Push notifications appear on the computer or phone even when DevFlow is closed. Each person turns them on under **Push notifications** on the profile page, separately in every browser.

| Event | Sent to |
|---|---|
| `@username` in chat or a whiteboard comment | That member |
| A task is assigned | The assignee |
| A direct message | The recipient |

- Nothing is shown while a DevFlow window has focus.
- Selecting a notification opens the related page.
- A subscription belongs to the login session. Logging out, ending the device from another one, or changing the password stops it.
- The message is encrypted between the backend and the browser. It contains the sender's name and up to 140 characters of text, which the device may show on its lock screen.

### Setup

1. Create a key pair once: `npx web-push generate-vapid-keys`
2. Put `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in `backend/.env`, and set `VAPID_SUBJECT` to a `mailto:` address for your team. Restart the backend.

Changing the keys invalidates existing subscriptions, so people must turn notifications off and on again. Delivery goes through the browser's own push service (Google, Mozilla, Apple, or Microsoft), which is free and needs no account. Only those services are accepted; `PUSH_ALLOWED_HOSTS` adds others.

Browsers allow push on `https` sites and on `localhost`. On iPhone and iPad it works only for sites added to the home screen, which DevFlow does not yet support.

### Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/push/key` | The public key, or `null` if push is not set up |
| `POST` | `/api/push/status` | Whether this browser's `endpoint` is registered |
| `PUT` | `/api/push/subscription` | Register: `endpoint`, `keys` |
| `DELETE` | `/api/push/subscription` | Remove: `endpoint` |
