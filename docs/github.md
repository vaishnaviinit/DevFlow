# GitHub Integration

> Pull requests, issues, and commits next to your tasks.
> Related: [project.md](project.md) · [task.md](task.md) · [deployment.md](deployment.md)

---

## Features

- Connect and disconnect a GitHub account from the profile page or a project's GitHub page.
- Link one repository to a project (workspace owner or admin).
- View the latest pull requests, issues, and commits.
- Create a task from a pull request or issue. The task card links back to GitHub.

Not built: automatic updates through webhooks, closing a task when a pull request merges, signing in with GitHub, and writing to GitHub.

---

## Setup

1. On GitHub, open **Settings**, **Developer settings**, **OAuth Apps**, **New OAuth App**.
2. Homepage URL: `http://localhost:3000`. Authorization callback URL: `http://localhost:3000/github/callback`.
3. Keep **Expire user access tokens** on. Leave wildcard matching and Device Flow off. Register, then generate a client secret.
4. Add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` to `backend/.env` and restart the backend.

The callback URL must equal `APP_URL` followed by `/github/callback`.

---

## Access and Security

- Each person sees repository data through their own GitHub account, so DevFlow never shows more than GitHub would.
- By default only public information is requested. Including private repositories requires GitHub's `repo` scope, which also grants write access; DevFlow only reads.
- Access and refresh tokens are encrypted (AES-256-GCM) with a key derived from `JWT_SECRET` and are never sent to the browser. Changing `JWT_SECRET` requires users to reconnect.
- The `state` value is signed, expires after 10 minutes, and is bound to the user who started the login.
- Expiring tokens are supported and recommended. An access token lasts 8 hours and is renewed automatically with the refresh token, which lasts 6 months and is replaced on every use. A user reconnects only if the refresh token expires or access is revoked.
- Renewal is serialised per user in server memory. Several backend instances would need a shared lock.
- Disconnecting removes the token and asks GitHub to revoke it.
- Task titles and repository links created in DevFlow are visible to all workspace members, including titles imported from a private repository.

---

## Endpoints

| Method | Path | Who |
|---|---|---|
| `GET` | `/api/github/status`, `/authorize-url`, `/repos` | any user |
| `POST` | `/api/github/connect` | any user |
| `DELETE` | `/api/github/connection` | any user |
| `PUT`, `DELETE` | `/api/projects/:id/github` | `OWNER`/`ADMIN` |
| `GET` | `/api/projects/:id/github/pulls`, `issues`, `commits` | member |
| `POST` | `/api/projects/:id/github/tasks` | member |
