# Frontend

> The DevFlow web application: its stack, structure, and conventions.
> Related: [architecture.md](architecture.md) · [api.md](api.md) · [folder-structure.md](folder-structure.md)

---

## Purpose

This document describes the frontend application and how to work in it.

Implemented today: registration, login, logout, and a dashboard that shows workspaces, projects, task totals, assigned tasks, and team members. You can create workspaces and projects. Each project has a task board where you can add, edit, move, and delete tasks. Deleting is limited to workspace owners and admins.

---

## Overview

- **Framework:** Next.js 16 using the App Router.
- **Library:** React 19.
- **Language:** TypeScript.
- **Styling:** Tailwind CSS 4.

The App Router organises the application by folders under `src/app/`, where each folder is a route and special files (`layout.tsx`, `page.tsx`) define layout and page content.

> [!WARNING]
> This project uses a recent version of Next.js whose APIs and conventions may differ from older tutorials and from prior knowledge. The repository includes an `AGENTS.md` note reminding contributors to check the installed version's documentation before writing code. When in doubt, follow the version in `frontend/package.json`.

---

## Current Structure

```text
frontend/src/
├── app/
│   ├── layout.tsx            # Fonts and page title
│   ├── page.tsx              # Sends you to /login or /dashboard
│   ├── globals.css           # Colour tokens
│   ├── login/page.tsx
│   ├── register/page.tsx
│   ├── forgot-password/page.tsx
│   ├── reset-password/[token]/page.tsx
│   ├── verify-email/[token]/page.tsx
│   ├── profile/page.tsx
│   ├── join/[code]/page.tsx  # Where an invite link leads
│   └── dashboard/
│       ├── chat/[workspaceId]/page.tsx  # Team chat
│       ├── page.tsx          # Sidebar and selected workspace
│       └── projects/[id]/page.tsx  # Task board of one project
├── components/
│   ├── ui.tsx                # Button, Field, Modal, Avatar, Logo
│   ├── auth-screen.tsx       # Shared login and register screen
│   ├── profile.tsx           # Profile and password forms
│   ├── verify-banner.tsx     # "Confirm your email" reminder
│   ├── center-card.tsx       # Layout for small account screens
│   ├── color-picker.tsx      # Project colours
│   ├── chat/                 # Chat screen, message line, and use-chat hook
│   ├── board/
│   │   ├── board.tsx         # Columns, cards, drag and drop
│   │   ├── filters.tsx       # Search and filters
│   │   ├── task-dialog.tsx   # Create and edit a task
│   │   ├── project-settings.tsx    # Edit and delete a project
│   │   └── date-picker.tsx   # Calendar for the due date
│   └── dashboard/
│       ├── workspace-settings.tsx  # Rename, transfer, leave, delete
│       ├── team.tsx          # Member list and roles
│       ├── invite-dialog.tsx # Links, codes, and invite by email
│       ├── join-dialog.tsx   # Join with a code
│       ├── overview.tsx      # Contents of one workspace
│       └── create-dialogs.tsx
└── lib/
    ├── api.ts                # All backend calls and token refresh
    ├── invite.ts             # Invite code helpers
    ├── realtime.ts           # Live updates (see realtime.md)
    ├── session.ts            # Who is logged in
    ├── task-status.ts        # Column names, colours, due dates
    └── types.ts              # Shapes of backend data
```

---

## Running It

1. Start the backend (`npm run dev` in `backend/`).
2. In `frontend/`, run `npm run dev` and open `http://localhost:3000`.

The API address defaults to `http://localhost:5000/api`. To change it, copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_API_URL`.

---

## Sessions

- The access token, refresh token, and user are kept in `localStorage`. This is simple, but any script running on the page can read them. Moving the refresh token to an `httpOnly` cookie set by the backend is a planned hardening step.
- When a request returns `401`, `lib/api.ts` refreshes the tokens once and repeats the request. Refreshes are serialised, including across tabs, because each refresh token works only once.
- Logging out in one tab logs out the others.

---

## Toast Messages

Short messages in the bottom right corner, from `components/toast.tsx`. The
`<Toaster />` in `app/layout.tsx` shows them; call `toast.success("Task saved")`,
`toast.error(...)`, or `toast.info(text, onClick)` from any component. No library
is used.

- Success messages disappear after 3.5 seconds, others after 7 seconds. At most four are shown.
- The notification bell also shows a new mention or task assignment as a toast; clicking it opens the item. This works on pages that have the bell.
- Use a toast to say that something happened. Keep errors about a form field inside the form, where they can be read while fixing it.

---

## Colours

The tokens are defined in `globals.css`: warm paper for the background, forest green for primary actions, with clay, honey, teal, and moss as accents. Use the token classes (`bg-forest`, `text-clay`) and not raw hex values. Only a light theme exists.

---

## Talking to the Backend

The frontend will call the backend's REST API (see [api.md](api.md)). The key points that shape frontend code:

- Every response is `{ success, data }` or `{ success: false, message }`, so a single API-client wrapper can unwrap `data` and throw on `success: false`.
- Protected requests send `Authorization: Bearer <token>`; the token comes from login and must be stored and attached to requests.
- Validation errors return a per-field `errors` object, which maps naturally onto form field errors.

> [!TIP]
> Centralise API calls in one `lib/api` module rather than calling `fetch` from components. That gives one place to attach the token, handle the response envelope, and manage errors.

---

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Framework | Next.js App Router | Modern routing, good defaults |
| Styling | Tailwind CSS with colour tokens | One place to change the look |
| API access | One client, `lib/api.ts` | Single place for tokens, envelope, and errors |
| Data loading | In client components | The session lives in the browser |
| Extra libraries | None | The screens are small enough without them |

---

## Future Improvements

- Ordering cards inside a column.
- Editing and deleting workspaces and projects.
- A single backend endpoint for workspace tasks. The dashboard currently makes one request per project.
- Frontend tests.

---

## Best Practices

- Keep pages thin; put reusable logic in components, hooks, and `lib/`.
- Do not call `fetch` directly from components; go through the central API client.
- Type API responses; do not use `any`.
- Follow the naming conventions in [coding-guidelines.md](coding-guidelines.md) (`PascalCase` components, `camelCase` functions).

---

## Developer Notes

- Run the frontend with `npm run dev` from the `frontend/` folder; it serves on `http://localhost:3000`.
- The backend's `CORS_ORIGIN` defaults to `http://localhost:3000`, so local development works without extra configuration.
- Check `frontend/package.json` for the exact Next.js and React versions before relying on any API.

---

_Next: [deployment.md](deployment.md) — deploying the frontend and backend._
