"""Live facts about tasks, read directly from the database.

Search is good at finding text, but bad at questions like "what is overdue?"
or "what should I do today?". Those need the real, complete task list.
"""

from datetime import date, datetime, timezone

from .. import config, db
from ..tokens import llm_count
from .actions import people
from .documents import shared_documents


def open_tasks(workspace_id: str) -> list[dict]:
    return db.query(
        """
        SELECT t.title, t.status::text AS status, t.priority::text AS priority,
               t."dueDate" AS due, t."assigneeId" AS assignee_id,
               u.name AS assignee, p.title AS project
        FROM "Task" t
        JOIN "Project" p ON p.id = t."projectId"
        LEFT JOIN "User" u ON u.id = t."assigneeId"
        WHERE p."workspaceId" = %s AND t."deletedAt" IS NULL AND p."deletedAt" IS NULL
          AND t.status <> 'DONE'
        """,
        workspace_id,
    )


def project_counts(workspace_id: str) -> list[dict]:
    return db.query(
        """
        SELECT p.title, p.status::text AS status,
               count(t.id) FILTER (WHERE t.status = 'TODO') AS todo,
               count(t.id) FILTER (WHERE t.status = 'IN_PROGRESS') AS doing,
               count(t.id) FILTER (WHERE t.status = 'REVIEW') AS review,
               count(t.id) FILTER (WHERE t.status = 'DONE') AS done
        FROM "Project" p
        LEFT JOIN "Task" t ON t."projectId" = p.id AND t."deletedAt" IS NULL
        WHERE p."workspaceId" = %s AND p."deletedAt" IS NULL
        GROUP BY p.id ORDER BY p.title
        """,
        workspace_id,
    )


def build_snapshot(member: dict, today: date | None = None) -> str:
    # the browser sends its own date, so "tomorrow" means the user's tomorrow
    today = today or datetime.now(timezone.utc).date()
    workspace_id = member["workspace_id"]
    tasks = open_tasks(workspace_id)

    def overdue(task):
        return task["due"] is not None and task["due"].date() < today

    # your tasks first, then overdue, high priority and closest due date
    priority = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}
    tasks.sort(
        key=lambda t: (
            t["assignee_id"] != member["user_id"],
            not overdue(t),
            priority[t["priority"]],
            t["due"] is None,
            t["due"].date() if t["due"] else today,
        )
    )
    mine = [t for t in tasks if t["assignee_id"] == member["user_id"]]

    lines = [
        f"Today: {today:%A, %d %B %Y}",
        f"Workspace: {member['workspace']}",
        f"Asking: {member['name']} (@{member['username']}), role {member['role']}",
        f"Open tasks: {len(tasks)} total, {sum(map(overdue, tasks))} overdue, "
        f"{sum(t['assignee_id'] is None for t in tasks)} unassigned",
        f"Assigned to the asking user: {len(mine)} open, {sum(map(overdue, mine))} overdue",
        "People: " + ", ".join(f"{p['name']} (@{p['username']})" for p in people(workspace_id)[:40]),
        "Projects (to do / in progress / review / done):",
    ]
    lines += [
        f"- {p['title']} [{p['status']}]: {p['todo']}/{p['doing']}/{p['review']}/{p['done']}"
        for p in project_counts(workspace_id)
    ]
    files = shared_documents(workspace_id)
    if files:
        lines.append(f"Shared documents ({len(files)}), newest first:")
        lines += [f"- {f['name']}, shared {f['at']:%Y-%m-%d}" for f in files[:8]]
    lines.append("Open tasks, the asking user's first:")

    used = llm_count("\n".join(lines))
    for shown, t in enumerate(tasks):
        line = (
            f"- {t['title']} | {t['project']} | {t['status']} | {t['priority']} | "
            f"{t['assignee'] or 'unassigned'} | "
            f"{'due ' + t['due'].strftime('%Y-%m-%d') if t['due'] else 'no due date'}"
            f"{' | OVERDUE' if overdue(t) else ''}"
        )
        used += llm_count(line) + 1
        if used > config.SNAPSHOT_TOKENS:
            # say it, so the model does not treat a cut list as complete
            lines.append(f"(list cut: {len(tasks) - shown} more open tasks are not shown)")
            break
        lines.append(line)
    return "\n".join(lines)
