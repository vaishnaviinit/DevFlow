"""Everything in a workspace that the assistant may read.

The rule: only show what every member of the workspace can already see.
So group conversations (private channels) are never read.
Deleted items and files that were uploaded but never sent are left out.
"""

import hashlib
from dataclasses import dataclass
from datetime import timedelta
from typing import Callable

from .. import db
from .chunker import Section
from .extract import IMAGES, NeedsOCR, extract
from .storage import read_file

# messages closer than this belong to the same conversation
CHAT_GAP = timedelta(hours=1)
CHAT_MAX_MESSAGES = 30


@dataclass
class Source:
    id: str
    kind: str  # project, task, chat, whiteboard, document, team
    title: str
    link: str  # page in the web app
    version: str  # changes when the content changes
    load: Callable[[], list[Section]]


def _hash(*parts) -> str:
    return hashlib.sha256("\x1f".join(str(p) for p in parts).encode()).hexdigest()


def _text_source(id, kind, title, link, text) -> Source:
    return Source(id, kind, title, link, _hash(title, link, text), lambda: [Section(text)])


def _team(workspace_id):
    rows = db.query(
        """
        SELECT u.name, u.username, m.role::text AS role
        FROM "WorkspaceMember" m JOIN "User" u ON u.id = m."userId"
        WHERE m."workspaceId" = %s ORDER BY u.name, u.id
        """,
        workspace_id,
    )
    text = "\n".join(f"{r['name']} (@{r['username']}), role {r['role']}" for r in rows)
    yield _text_source("team", "team", "Workspace members", "/dashboard", text)


def _projects(workspace_id):
    rows = db.query(
        """
        SELECT id, title, description, status::text AS status, "githubRepo" AS repo
        FROM "Project" WHERE "workspaceId" = %s AND "deletedAt" IS NULL
        """,
        workspace_id,
    )
    for r in rows:
        text = f"Project: {r['title']}\nStatus: {r['status']}"
        if r["repo"]:
            text += f"\nGitHub repository: {r['repo']}"
        text += f"\nDescription: {r['description'] or 'none'}"
        yield _text_source(
            f"project:{r['id']}", "project", r["title"], f"/dashboard/projects/{r['id']}", text
        )


def _tasks(workspace_id):
    rows = db.query(
        """
        SELECT t.id, t.title, t.description, t.status::text AS status,
               t.priority::text AS priority, t."dueDate" AS due, t."githubUrl" AS github,
               p.id AS project_id, p.title AS project, u.name AS assignee
        FROM "Task" t
        JOIN "Project" p ON p.id = t."projectId"
        LEFT JOIN "User" u ON u.id = t."assigneeId"
        WHERE p."workspaceId" = %s AND t."deletedAt" IS NULL AND p."deletedAt" IS NULL
        """,
        workspace_id,
    )
    for r in rows:
        due = f"{r['due']:%Y-%m-%d}" if r["due"] else "no date"
        text = (
            f"Task: {r['title']}\nProject: {r['project']}\nStatus: {r['status']}\n"
            f"Priority: {r['priority']}\nAssigned to: {r['assignee'] or 'nobody'}\nDue: {due}"
        )
        if r["github"]:
            text += f"\nGitHub: {r['github']}"
        text += f"\nDescription: {r['description'] or 'none'}"
        yield _text_source(
            f"task:{r['id']}", "task", r["title"], f"/dashboard/projects/{r['project_id']}", text
        )


def _chat(workspace_id):
    rows = db.query(
        """
        SELECT m.id, m.body, m."createdAt" AS at, u.name,
               c.id AS channel_id, c.name AS channel
        FROM "Message" m JOIN "User" u ON u.id = m."senderId"
        LEFT JOIN "Channel" c ON c.id = m."channelId"
        WHERE m."workspaceId" = %s AND m."deletedAt" IS NULL AND m.body <> ''
          AND (m."channelId" IS NULL OR c."isPrivate" = false)
        ORDER BY c.id NULLS FIRST, m."createdAt", m.id
        """,
        workspace_id,
    )
    groups: list[list[dict]] = []
    for row in rows:
        group = groups[-1] if groups else None
        if (
            group is None
            or row["channel_id"] != group[-1]["channel_id"]
            or row["at"] - group[-1]["at"] > CHAT_GAP
            or len(group) >= CHAT_MAX_MESSAGES
        ):
            groups.append([row])
        else:
            group.append(row)

    for group in groups:
        text = "\n".join(f"[{m['at']:%Y-%m-%d %H:%M} UTC] {m['name']}: {m['body']}" for m in group)
        channel, channel_id = group[0]["channel"], group[0]["channel_id"]
        where = f" in #{channel}" if channel else ""
        yield _text_source(
            f"chat:{group[0]['id']}",
            "chat",
            f"Chat{where} on {group[0]['at']:%d %b %Y}",
            f"/dashboard/chat/{workspace_id}" + (f"/{channel_id}" if channel_id else ""),
            text,
        )


def _whiteboards(workspace_id):
    rows = db.query(
        """
        SELECT w.id, w.title, e.data->>'text' AS text
        FROM "Whiteboard" w
        LEFT JOIN "BoardElement" e
          ON e."boardId" = w.id AND e.deleted = false AND coalesce(e.data->>'text', '') <> ''
        WHERE w."workspaceId" = %s AND w."deletedAt" IS NULL
        ORDER BY w.id, (e.data->>'y')::float, (e.data->>'x')::float, e.id
        """,
        workspace_id,
    )
    boards: dict[str, dict] = {}
    for r in rows:
        board = boards.setdefault(r["id"], {"title": r["title"], "lines": []})
        if r["text"]:
            board["lines"].append(r["text"])
    for board_id, board in boards.items():
        text = f"Whiteboard: {board['title']}\n" + "\n".join(board["lines"])
        yield _text_source(
            f"board:{board_id}",
            "whiteboard",
            board["title"],
            f"/dashboard/boards/{workspace_id}/{board_id}",
            text,
        )


def _load_file(key: str, name: str, ocr: bool = False) -> list[Section]:
    # do not download a picture just to learn that it needs OCR
    if not ocr and name.lower().endswith(IMAGES):
        raise NeedsOCR()
    return extract(read_file(key), name, ocr)


def _documents(workspace_id):
    rows = db.query(
        """
        SELECT a.id, a."fileName" AS name, a."storageKey" AS key, a.kind::text AS kind
        FROM "Attachment" a
        LEFT JOIN "Message" m ON m.id = a."messageId"
        LEFT JOIN "Channel" c ON c.id = m."channelId"
        LEFT JOIN "Whiteboard" w ON w.id = a."boardId"
        WHERE a."workspaceId" = %s AND a.kind IN ('DOCUMENT', 'IMAGE')
          AND ((a."messageId" IS NOT NULL AND m."deletedAt" IS NULL AND c."isPrivate" IS NOT TRUE)
               OR (a."boardId" IS NOT NULL AND w."deletedAt" IS NULL))
        """,
        workspace_id,
    )
    for r in rows:
        yield Source(
            f"file:{r['id']}",
            "image" if r["kind"] == "IMAGE" else "document",
            r["name"],
            f"/dashboard/chat/{workspace_id}",
            # an uploaded file never changes, so we read it only once
            _hash(r["key"], r["name"]),
            lambda ocr=False, key=r["key"], name=r["name"]: _load_file(key, name, ocr),
        )


def load_sources(workspace_id: str) -> list[Source]:
    loaders = [_team, _projects, _tasks, _chat, _whiteboards, _documents]
    return [source for loader in loaders for source in loader(workspace_id)]
