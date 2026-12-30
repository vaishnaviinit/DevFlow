# Database

> The DevFlow data model: the Prisma schema, the models that exist today, their relationships, and how migrations work.
> Related: [backend.md](backend.md) · [authentication.md](authentication.md) · [architecture.md](architecture.md)

---

## Purpose

This document describes the database as it actually is, and the shape it is planned to grow into. It is the reference for anyone adding a model or writing a query. The database is PostgreSQL, and it is accessed only through Prisma from within services (see [backend.md](backend.md)).

---

## Overview

- **Database:** PostgreSQL 14 or newer.
- **Toolkit:** [Prisma](https://www.prisma.io) — the schema in `prisma/schema.prisma` is the single source of truth, migrations are versioned SQL, and queries are type-safe.
- **Identifiers:** every model uses a `cuid()` string as its primary key. CUIDs are collision-resistant and non-sequential, so ids do not leak record counts or ordering.
- **Timestamps:** models carry `createdAt` and `updatedAt`, managed by Prisma.

> [!IMPORTANT]
> Implemented today: `User`, `Workspace`, `WorkspaceMember`, and `Project`, and `Task` (with the `WorkspaceRole`, `ProjectStatus`, `TaskStatus`, and `TaskPriority` enums). The rest of the [product roadmap](roadmap.md) — Message, Whiteboard, Notification, and so on — is **planned** and not yet in the schema. This document marks each clearly.

---

## Current Schema

```prisma
model User {
  id              String            @id @default(cuid())
  name            String
  email           String            @unique
  passwordHash    String
  avatar          String?
  bio             String?
  githubUrl       String?
  linkedinUrl     String?
  isActive        Boolean           @default(true)
  createdAt       DateTime          @default(now())
  updatedAt       DateTime          @updatedAt
  lastLoginAt     DateTime?
  sessions        Session[]
  oauthAccounts   OAuthAccount[]
  memberships     WorkspaceMember[]
  ownedWorkspaces Workspace[]       @relation("WorkspaceOwner")
  createdProjects Project[]         @relation("ProjectCreator")
  createdTasks    Task[]            @relation("TaskCreator")
  assignedTasks   Task[]            @relation("TaskAssignee")
  createdInvites  Invite[]          @relation("InviteCreator")
  emailVerifiedAt DateTime?
  emailTokens     EmailToken[]
  username        String            @unique
  messages        Message[]
}

model Workspace {
  id          String            @id @default(cuid())
  name        String
  description String?
  ownerId     String
  createdAt   DateTime          @default(now())
  updatedAt   DateTime          @updatedAt
  deletedAt   DateTime?
  owner       User              @relation("WorkspaceOwner", fields: [ownerId], references: [id])
  members     WorkspaceMember[]
  projects    Project[]
  invites     Invite[]
}

model WorkspaceMember {
  id          String        @id @default(cuid())
  workspaceId String
  userId      String
  role        WorkspaceRole @default(MEMBER)
  joinedAt    DateTime      @default(now())
  user        User          @relation(fields: [userId], references: [id])
  workspace   Workspace     @relation(fields: [workspaceId], references: [id])

  @@unique([workspaceId, userId])
  @@index([userId])
}

model Project {
  id          String        @id @default(cuid())
  workspaceId String
  title       String
  description String?
  status      ProjectStatus @default(ACTIVE)
  color       String?
  createdBy   String
  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt
  deletedAt   DateTime?
  workspace   Workspace     @relation(fields: [workspaceId], references: [id])
  creator     User          @relation("ProjectCreator", fields: [createdBy], references: [id])
  tasks       Task[]

  @@index([workspaceId])
}

model Task {
  id          String       @id @default(cuid())
  projectId   String
  title       String
  description String?
  status      TaskStatus   @default(TODO)
  priority    TaskPriority @default(MEDIUM)
  assigneeId  String?
  dueDate     DateTime?
  createdBy   String
  createdAt   DateTime     @default(now())
  updatedAt   DateTime     @updatedAt
  deletedAt   DateTime?
  project     Project      @relation(fields: [projectId], references: [id])
  creator     User         @relation("TaskCreator", fields: [createdBy], references: [id])
  assignee    User?        @relation("TaskAssignee", fields: [assigneeId], references: [id])

  @@index([projectId])
  @@index([assigneeId])
}

model Invite {
  id          String        @id @default(cuid())
  workspaceId String
  codeHash    String        @unique
  role        WorkspaceRole @default(MEMBER)
  createdBy   String
  expiresAt   DateTime
  maxUses     Int
  useCount    Int           @default(0)
  revokedAt   DateTime?
  createdAt   DateTime      @default(now())
  workspace   Workspace     @relation(fields: [workspaceId], references: [id])
  creator     User          @relation("InviteCreator", fields: [createdBy], references: [id])

  @@index([workspaceId])
}

model EmailToken {
  id        String         @id @default(cuid())
  userId    String
  type      EmailTokenType
  tokenHash String         @unique
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime       @default(now())
  user      User           @relation(fields: [userId], references: [id])

  @@index([userId])
}

enum EmailTokenType {
  VERIFY_EMAIL
  RESET_PASSWORD
}

model Message {
  id          String    @id @default(cuid())
  workspaceId String
  senderId    String
  clientId    String
  body        String
  createdAt   DateTime  @default(now())
  editedAt    DateTime?
  deletedAt   DateTime?
  workspace   Workspace @relation(fields: [workspaceId], references: [id])
  sender      User      @relation(fields: [senderId], references: [id])

  @@unique([senderId, clientId])
  @@index([workspaceId, createdAt])
}

model Notification {
  id          String           @id @default(cuid())
  userId      String
  actorId     String
  workspaceId String
  type        NotificationType // MENTION, TASK_ASSIGNED
  preview     String
  messageId   String?
  taskId      String?
  projectId   String?
  readAt      DateTime?
  createdAt   DateTime         @default(now())
}

model Attachment {
  id          String         @id @default(cuid())
  workspaceId String
  uploaderId  String
  messageId   String?
  fileName    String
  mimeType    String
  size        Int
  kind        AttachmentKind // IMAGE, DOCUMENT, AUDIO
  storageKey  String         @unique
  createdAt   DateTime       @default(now())
}

enum WorkspaceRole {
  OWNER
  ADMIN
  MEMBER
}

enum ProjectStatus {
  ACTIVE
  ARCHIVED
  COMPLETED
}

enum TaskStatus {
  TODO
  IN_PROGRESS
  REVIEW
  DONE
}

enum TaskPriority {
  LOW
  MEDIUM
  HIGH
}
```

---

`DirectMessage` holds private messages: `workspaceId`, `senderId`, `recipientId`, `body`, and `readAt`. An `Attachment` sent privately points to it through `directMessageId`. It is separate from `Message` on purpose, so that no team-wide query can return private text. See [chat.md](chat.md#direct-messages).

---

`GithubWebhook` holds one encrypted secret per project for GitHub webhooks. `Activity.actorId` is empty when a change came from a GitHub user who is not connected to DevFlow; `externalActor` then holds their GitHub name.

---

`BoardComment` holds whiteboard comments. A thread is a comment with no `parentId`, and replies point to it. `Notification.boardId` and `commentId` are set when a comment mentions someone.

`Channel` is an extra chat in a workspace, either public or a private group. `Message.channelId` points to it, and is empty for the General chat. `ChannelMember` lists who is in a group, and records how far each person has read in any channel. `Notification.channelId` is set for a mention in one. See [chat.md](chat.md#channels-and-group-conversations).

`Whiteboard.timerEndsAt`, `votesPerPerson`, and `votingOpen` hold the shared timer and the current vote, and `BoardVote` counts each person's votes on each item. See [whiteboard.md](whiteboard.md#timer-and-voting).

`Project.githubCloseIssues` and `GithubConnection.canWrite` control writing to GitHub. See [github.md](github.md#writing-to-github).

---

## Entity Relationship Diagram (Current)

```mermaid
erDiagram
    USER ||--o{ WORKSPACE_MEMBER : "has memberships"
    WORKSPACE ||--o{ WORKSPACE_MEMBER : "has members"

    USER {
        string id PK
        string name
        string email UK
        string passwordHash
        boolean isActive
        datetime lastLoginAt
    }
    WORKSPACE {
        string id PK
        string name
        string ownerId
    }
    WORKSPACE_MEMBER {
        string id PK
        string workspaceId FK
        string userId FK
        enum role
        datetime joinedAt
    }
```

`WorkspaceMember` is a **join table**. A user can belong to many workspaces, and a workspace can have many members; the join table represents that many-to-many relationship and also stores each member's role.

---

## Relationships and Constraints

| Relationship | Type | How it is enforced |
|---|---|---|
| User ↔ Workspace | Many-to-many | Through `WorkspaceMember` |
| WorkspaceMember → User | Many-to-one | `userId` foreign key |
| WorkspaceMember → Workspace | Many-to-one | `workspaceId` foreign key |
| One membership per user per workspace | Uniqueness | `@@unique([workspaceId, userId])` |
| One account per email | Uniqueness | `@unique` on `User.email` |

> [!NOTE]
> `Workspace.ownerId` currently records the owner as a plain field, not a formal foreign-key relation to `User`. Making it a proper relation is a small planned refinement once the workspace module is built.

---

## Indexes

Indexes make lookups fast. The current schema has these, created automatically by Prisma:

- **Primary keys** on every `id`.
- **`User.email`** — unique, and used on every login and registration lookup.
- **`WorkspaceMember(workspaceId, userId)`** — the unique composite, which also speeds up membership checks.

> [!TIP]
> The rule going forward: add an index whenever a query filters, sorts, or joins on a column. For example, `Task.projectId` and `Task.assigneeId` are indexed because tasks are constantly listed by project and by assignee.

---

## Planned Schema

The models below are on the roadmap and are shown here so the data model's direction is clear. They are **not yet implemented**.

```mermaid
erDiagram
    USER ||--o{ WORKSPACE_MEMBER : has
    WORKSPACE ||--o{ WORKSPACE_MEMBER : has
    WORKSPACE ||--o{ PROJECT : contains
    PROJECT  ||--o{ TASK : contains
    USER     ||--o{ TASK : "assigned / created"
    WORKSPACE ||--o{ MESSAGE : contains
    USER     ||--o{ MESSAGE : sends
    WORKSPACE ||--o{ WHITEBOARD : contains
    WHITEBOARD ||--o{ WHITEBOARD_ELEMENT : contains
    USER     ||--o{ NOTIFICATION : receives
    USER     ||--|| GITHUB_CONNECTION : has
```

| Planned model | Purpose |
|---|---|
| `Message` | A chat message in a workspace |
| `Whiteboard` / `WhiteboardElement` | A canvas and the shapes on it |
| `Notification` | An event for a user, with read state |
| `GithubConnection` | A user's linked GitHub account and token |

These will follow the same conventions: `cuid()` ids, timestamps, foreign keys with matching indexes, and enums for fixed value sets (task status, priority, notification type).

---

## Migrations

Prisma migrations are versioned SQL files in `prisma/migrations/`:

| Migration | Contents |
|---|---|
| `..._init` | Created `User`, `Workspace`, `WorkspaceMember`, and the `WorkspaceRole` enum |
| `..._auth_fields` | Added authentication-related fields to `User` |
| `..._workspace_module` | Added `Workspace.deletedAt`, the owner relation, and `WorkspaceMember(userId)` index |
| `..._project_module` | Added the `Project` model, the `ProjectStatus` enum, and its indexes/relations |
| `..._task_module` | Added the `Task` model, the `TaskStatus` and `TaskPriority` enums, and indexes |
| `..._whiteboard` | Added `Whiteboard`, `BoardElement`, and `Attachment.boardId` |
| `..._github_token_refresh` | Added the refresh token and expiry dates to `GithubConnection` |
| `..._github_integration` | Added `GithubConnection`, `Project.githubRepo`, `Task.githubUrl`, and `Task.githubNumber` |
| `..._notifications_and_attachments` | Added the `Notification` and `Attachment` models and `WorkspaceMember.lastReadAt` |
| `..._usernames_and_chat` | Added a unique `User.username` (filled in for existing accounts) and the `Message` model |
| `..._profile_and_email_tokens` | Added `User.emailVerifiedAt`, the `EmailToken` model, and the `EmailTokenType` enum |
| `..._invite_links` | Added the `Invite` model (hashed code, role, expiry, use count) |
| `..._refresh_tokens` | Added `User.refreshTokenExpiresAt` and a unique index on `User.refreshToken` |
| `..._sessions_oauth_email_invites` | Added `Session`, `OAuthAccount`, and `Invite.email`; moved refresh tokens into sessions; made `passwordHash` optional |

**Workflow:**

```bash
# After editing schema.prisma, create and apply a migration in development
npm run prisma:migrate      # prisma migrate dev

# Regenerate the type-safe client (also runs as part of migrate)
npm run prisma:generate

# In production, apply existing migrations without generating new ones
npx prisma migrate deploy
```

> [!WARNING]
> Never edit a migration that has already been applied to a shared or production database. Create a new migration instead. Changing applied migrations puts environments out of sync.

---

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Primary keys | `cuid()` strings | Non-sequential; do not leak counts or order |
| Many-to-many | Explicit join table (`WorkspaceMember`) | Lets the relationship carry data (role, joinedAt) |
| Fixed value sets | Enums (`WorkspaceRole`) | Type-safe and self-documenting |
| Uniqueness | Database constraints | The real guarantee, not just app checks |
| Schema location | One `schema.prisma` | Single source of truth for the model |

---

## Tradeoffs

- **CUID vs auto-increment integers:** CUIDs are safer to expose and easier to merge across systems, at the cost of slightly larger keys. For this application the safety is worth it.
- **Explicit join table** adds a model, but it is what allows a membership to have a role and a join date — a plain implicit relation could not.
- **Prisma** gives excellent type safety; genuinely complex queries occasionally need raw SQL, which Prisma supports when needed.

---

## Scalability

The near-term scaling levers are covered in [system-design.md](system-design.md#database-scaling): add indexes as query patterns appear, introduce connection pooling once there is more than one backend instance, then read replicas for read-heavy load, and partitioning for very large tables such as messages. None of this changes the schema; it changes how the database is deployed.

---

## Best Practices

- Access the database only from services, never from controllers.
- Use a Prisma `select` to return only the fields a response needs, and never select `passwordHash`.
- Add an index whenever a new query filters, sorts, or joins on a column.
- Enforce real invariants with database constraints, not only application code.
- Create a new migration for every schema change; never edit an applied one.

---

## Developer Notes

- `passwordHash` is a sensitive column on `User` (empty for Google and GitHub sign-ups). The auth code uses a `publicUserSelect` that excludes it (see [authentication.md](authentication.md)).
- `Session` holds one row per logged-in device with a SHA-256 hash of its refresh token, and `OAuthAccount` links Google or GitHub accounts (see [authentication.md](authentication.md#refresh-tokens-and-logout)).
- `isActive` supports deactivating accounts; the `/me` endpoint reads the live record so a deactivation takes effect immediately.
- Open `npm run prisma:studio` to browse and edit the database visually during development.

---

_Next: [api.md](api.md) — API conventions, response format, and endpoints._
