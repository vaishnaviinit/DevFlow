# Live Updates

> How the website learns that a teammate changed something.
> Related: [api.md](api.md) · [frontend.md](frontend.md) · [architecture.md](architecture.md)

---

## Overview

The backend runs Socket.IO on the same port as the API. When something changes in a workspace, the server sends its members one small message:

```json
{ "workspaceId": "cmy5..." }
```

The website then loads the data again through the normal API. No task or project data travels over the socket, so the API's permission checks remain the only way to read data.

---

## Connection and Security

- The client sends its access token when connecting. A missing or invalid token is refused.
- The server alone decides which rooms a connection joins, based on workspace membership. The client cannot request a room.
- The connection is closed when the token expires. The client renews the token and reconnects.
- A removed member receives one final message and is then taken out of the workspace room.
- After reconnecting, the client reloads, because it may have missed messages.

---

## What Sends a Message

`broadcast.middleware.ts` watches every successful non-`GET` request that has `req.workspace`, which the access guards set. This covers tasks, projects, members, and workspace settings. Accepting an invite has no such guard, so its controller calls `notifyWorkspace` directly.

A new route that changes workspace data through the existing guards needs no extra code.

---

## Limits

- One backend instance only. Several instances would need the Socket.IO Redis adapter.
- Online presence and typing indicators exist in chat only (see [chat.md](chat.md)).
- If two people edit the same field, the last save wins. The task dialog sends only the fields that were changed, so edits to different fields are both kept.

---

## Code

| File | Responsibility |
|---|---|
| `backend/src/realtime/socket.ts` | Server, authentication, rooms |
| `backend/src/realtime/broadcast.middleware.ts` | Detects changes |
| `frontend/src/lib/realtime.ts` | Connection and the `useLiveUpdates` hook |
