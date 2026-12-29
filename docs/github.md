# GitHub Integration

> Pull requests, issues, and commits next to your tasks.
> Related: [project.md](project.md) · [task.md](task.md) · [deployment.md](deployment.md)

---

## Features

- Connect and disconnect a GitHub account from the profile page or a project's GitHub page.
- Link one repository to a project (workspace owner or admin).
- View the latest pull requests, issues, and commits.
- Create a task from a pull request or issue. The task card links back to GitHub.

- Automatic updates through webhooks: tasks move by themselves when pull requests and issues change.

Signing in with GitHub is described in [authentication.md](authentication.md). Not built: writing to GitHub.

---

## Setup

1. On GitHub, open **Settings**, **Developer settings**, **OAuth Apps**, **New OAuth App**.
2. Homepage URL: `http://localhost:3000`. Authorization callback URL: `http://localhost:3000/github/callback`.
3. Keep **Expire user access tokens** on. Leave wildcard matching and Device Flow off. Register, then generate a client secret.
4. Add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` to `backend/.env` and restart the backend.

The callback URL must equal `APP_URL` followed by `/github/callback`.

---

## Automatic Updates (Webhooks)

GitHub sends a message to DevFlow when something happens in a repository. No extra GitHub permission is needed, because the webhook is added by hand by someone who manages the repository.

### Turning it on

1. Open the project's GitHub page and link a repository.
2. Under **Automatic updates**, select **Turn on**. DevFlow shows a payload URL and a secret. The secret is shown only once.
3. On GitHub, open the repository's **Settings**, **Webhooks**, **Add webhook**.
4. Paste the payload URL and the secret. Set the content type to **application/json**.
5. Choose **Let me select individual events** and tick **Pushes**, **Pull requests**, and **Issues**.
6. Save. GitHub sends a test message, and the DevFlow page changes to **Working**.

### What happens

| On GitHub | In DevFlow |
|---|---|
| A pull request is opened, reopened, or marked ready | Linked tasks in To do or In progress move to Review |
| A pull request is merged | Linked tasks move to Done |
| A pull request is closed without merging | Recorded in project activity only |
| An issue is closed | Its task moves to Done, unless closed as "not planned" |
| An issue is reopened | Its task moves from Done back to To do |
| Commits are pushed to the default branch | Recorded in project activity |

A task is linked to a pull request or issue when it was created from it on the GitHub page. A pull request also covers the tasks of issues that its title or description closes, for example `Closes #12`. These count as done only when the pull request is merged into the default branch, as on GitHub.

Activity shows the member's name if they connected that GitHub account, and otherwise the GitHub name. Draft pull requests are ignored until marked ready.

### Testing on your own computer

GitHub cannot reach `localhost`. A tunnel gives the backend a temporary public address. Cloudflare's quick tunnel is free and needs no account or payment card.

1. Install it once: `winget install --id Cloudflare.cloudflared`
2. With the backend running, start it in a new terminal: `cloudflared tunnel --url http://localhost:5000`
3. Copy the `https://....trycloudflare.com` address it prints into `backend/.env` as `WEBHOOK_URL`, then restart the backend.
4. Turn on automatic updates as described above.

While the tunnel runs, the whole local backend is reachable from the internet, so stop it (`Ctrl+C`) after testing. The address changes every time it starts, so the payload URL on GitHub must be updated. In production, set `WEBHOOK_URL` to the backend's real address.

### Security

- Every message must be signed with the project's secret (HMAC SHA-256). Unsigned or wrongly signed messages are rejected.
- The message must come from the repository that is linked to the project.
- The secret is stored encrypted, in a table separate from the project.
- Only owners and admins can turn updates on or off. Unlinking or changing the repository removes the webhook from DevFlow; delete it on GitHub as well.
- Messages are limited to 5 MB and 300 per minute. Messages missed while the backend was down are not replayed automatically; GitHub can redeliver them from the webhook's page.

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
| `GET`, `POST`, `DELETE` | `/api/projects/:id/github/webhook` | `OWNER`/`ADMIN` |
| `POST` | `/api/webhooks/github/:projectId` | GitHub, verified by signature |
