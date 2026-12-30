"""Task changes the assistant can suggest.

The model never changes anything. It names a task, a project and a person in
plain words. We match those names to real records and make a proposal. The user
checks it on the page and confirms, and only then the browser calls the backend
with the user's own login, so the normal permission checks apply.
"""

import json
import re
import uuid
from datetime import date

from .. import db

MAX_ACTIONS = 10

STATUSES = {"TODO": "To do", "IN_PROGRESS": "In progress", "REVIEW": "Review", "DONE": "Done"}
PRIORITIES = {"LOW": "Low", "MEDIUM": "Medium", "HIGH": "High"}


def _text(description: str, optional: bool = True) -> dict:
    # the model sometimes sends null for a field it does not use, so allow that
    return {"type": ["string", "null"] if optional else "string", "description": description}


_FIELDS = {
    "description": _text("More detail about the task"),
    "status": _text("TODO, IN_PROGRESS, REVIEW or DONE"),
    "priority": _text("LOW, MEDIUM or HIGH"),
    "assignee": _text('The name the user said, or a username from People. "me" for the asking user, or "none"'),
    "due_date": _text('YYYY-MM-DD, or "none" to remove the date'),
}


def _tool(name: str, description: str, list_name: str, item: dict, required: list[str]) -> dict:
    # a list, because the model makes only one tool call in an answer
    items = {"type": "object", "properties": item, "required": required}
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": {list_name: {"type": "array", "items": items}},
                "required": [list_name],
            },
        },
    }


TOOLS = [
    _tool(
        "create_tasks",
        "Suggest new tasks, all of them in one call. The user must confirm before they exist.",
        "tasks",
        {
            "title": _text("Short task title", optional=False),
            "project": _text("Project title from LIVE DATA"),
            **_FIELDS,
        },
        ["title"],
    ),
    _tool(
        "update_tasks",
        "Suggest changes to existing tasks. Send only the fields that must change.",
        "changes",
        {
            "task": _text("Current title of the task", optional=False),
            "project": _text("Its project, if two tasks share the title"),
            "new_title": _text("A new title, only when renaming"),
            **_FIELDS,
        },
        ["task"],
    ),
]


class Problem(Exception):
    """Something we could not work out. The message is shown to the user."""


def people(workspace_id: str) -> list[dict]:
    return db.query(
        """
        SELECT u.id, u.name, u.username
        FROM "WorkspaceMember" m JOIN "User" u ON u.id = m."userId"
        WHERE m."workspaceId" = %s ORDER BY u.name
        """,
        workspace_id,
    )


def projects(workspace_id: str) -> list[dict]:
    return db.query(
        'SELECT id, title FROM "Project" WHERE "workspaceId" = %s AND "deletedAt" IS NULL',
        workspace_id,
    )


def tasks(workspace_id: str) -> list[dict]:
    return db.query(
        """
        SELECT t.id, t.title, t.description, t.status::text AS status,
               t.priority::text AS priority, t."dueDate" AS due,
               t."assigneeId" AS assignee_id, p.id AS project_id, p.title AS project
        FROM "Task" t JOIN "Project" p ON p.id = t."projectId"
        WHERE p."workspaceId" = %s AND t."deletedAt" IS NULL AND p."deletedAt" IS NULL
        """,
        workspace_id,
    )


def _same(a: str, b: str) -> bool:
    return " ".join(a.split()).casefold() == " ".join(b.split()).casefold()


def _find(wanted: str, rows: list[dict]) -> list[dict]:
    """Exact title first. If there is none, titles that contain the words."""
    exact = [r for r in rows if _same(r["title"], wanted)]
    return exact or [r for r in rows if wanted.casefold() in r["title"].casefold()]


def _project(wanted: str, rows: list[dict]) -> dict:
    if not rows:
        raise Problem("There is no project yet. Create one first.")
    if not wanted:
        if len(rows) == 1:
            return rows[0]
        names = ", ".join(sorted(r["title"] for r in rows)[:8])
        raise Problem(f"Which project should the task go in? You have: {names}.")
    found = _find(wanted, rows)
    if len(found) != 1:
        raise Problem(f'I could not tell which project "{wanted}" means.')
    return found[0]


def _task(wanted: str, project: str, rows: list[dict]) -> dict:
    if project:
        rows = [r for r in rows if project.casefold() in r["project"].casefold()]
    found = _find(wanted, rows) if wanted else []
    if not found:
        raise Problem(f'I could not find a task called "{wanted}".')
    if len(found) > 1:
        names = ", ".join(f'"{r["title"]}" ({r["project"]})' for r in found[:4])
        raise Problem(f'More than one task matches "{wanted}": {names}. Which one do you mean?')
    return found[0]


def _person(wanted: str, rows: list[dict], user_id: str) -> str | None:
    """The user id, or None for "nobody"."""
    name = wanted.lstrip("@").strip()
    if name.casefold() in ("none", "nobody", "unassigned"):
        return None
    if name.casefold() in ("me", "myself"):
        return user_id
    for matches in (
        lambda r: _same(r["username"], name),
        lambda r: _same(r["name"], name),
        lambda r: _same(r["name"].split()[0] if r["name"].split() else "", name),
    ):
        found = [r for r in rows if matches(r)]
        if len(found) == 1:
            return found[0]["id"]
        if found:
            break
    raise Problem(f'I could not tell which member "{wanted}" is. Use their @username.')


def _said(words: str, text: str) -> bool:
    return bool(re.search(rf"(?<!\w){re.escape(words)}(?!\w)", text, re.IGNORECASE))


def _check_name(user_id: str, members: list[dict], question: str):
    """The model tends to pick one of two people with the same first name."""
    chosen = next((m for m in members if m["id"] == user_id), None)
    if not chosen or not chosen["name"].split():
        return
    first = chosen["name"].split()[0]
    same = [m for m in members if m["name"].split()[:1] and _same(m["name"].split()[0], first)]
    exact = _said(chosen["name"], question) or _said("@" + chosen["username"], question)
    if len(same) > 1 and _said(first, question) and not exact:
        names = " or ".join(f"{m['name']} (@{m['username']})" for m in same)
        raise Problem(f"Which {first} do you mean: {names}?")


def _choice(value: str, allowed: dict, label: str) -> str:
    key = value.strip().upper().replace(" ", "_").replace("TO_DO", "TODO")
    if key not in allowed:
        raise Problem(f'"{value}" is not a {label}. Use one of: {", ".join(allowed.values())}.')
    return key


def _date(value: str) -> str | None:
    if value.casefold() == "none":
        return None
    try:
        return date.fromisoformat(value[:10]).isoformat()
    except ValueError:
        raise Problem(f'I did not understand the date "{value}".')


def _title(value: str) -> str:
    value = " ".join(value.split())
    if not 2 <= len(value) <= 200:
        raise Problem("A task title needs 2 to 200 characters.")
    return value


def _fields(args: dict, members: list[dict], user_id: str) -> dict:
    """The values the model sent, checked and in the backend's format."""
    body = {}
    if args.get("description"):
        body["description"] = args["description"][:5000]
    if args.get("status"):
        body["status"] = _choice(args["status"], STATUSES, "status")
    if args.get("priority"):
        body["priority"] = _choice(args["priority"], PRIORITIES, "priority")
    if args.get("assignee"):
        body["assigneeId"] = _person(args["assignee"], members, user_id)
    if args.get("due_date"):
        body["dueDate"] = _date(args["due_date"])
    return body


_LABELS = {
    "title": "Title",
    "description": "Description",
    "status": "Status",
    "priority": "Priority",
    "assigneeId": "Assignee",
    "dueDate": "Due date",
}


def _shown(field: str, value, members: list[dict]) -> str:
    """A stored value as a person would read it."""
    if field == "assigneeId":
        return next((m["name"] for m in members if m["id"] == value), "Nobody")
    if not value:
        return "None"
    if field == "status":
        return STATUSES[value]
    if field == "priority":
        return PRIORITIES[value]
    return value


def _create(args: dict, data: dict, user_id: str) -> dict:
    project = _project(args.get("project", ""), data["projects"])
    body = {"title": _title(args.get("title", "")), **_fields(args, data["people"], user_id)}
    earlier = _find_pending(body["title"], data["pending"], project["id"])
    made = _new_task(project, body, data)
    if earlier:  # asked again, so the old card must not be confirmed as well
        made["replaces"] = earlier["id"]
    return made


def _find_pending(title: str, pending: list[dict], project_id: str = "") -> dict | None:
    """A suggested new task that the user has not answered yet."""
    return next(
        (
            a
            for a in reversed(pending)
            if _same(a["title"], title) and project_id in ("", a["projectId"])
        ),
        None,
    )


def _new_task(project: dict, body: dict, data: dict) -> dict:
    # a new task simply has no assignee or date, so leave those out
    body = {k: v for k, v in body.items() if v is not None and k != "projectId"}
    return {
        "type": "create",
        "title": body["title"],
        "projectId": project["id"],
        "project": project["title"],
        "changes": [
            {"label": _LABELS[k], "to": _shown(k, v, data["people"])}
            for k, v in body.items()
            if k != "title"
        ],
        "body": {"projectId": project["id"], **body},
    }


def _update(args: dict, data: dict, user_id: str) -> dict:
    try:
        task = _task(args.get("task", ""), args.get("project", ""), data["tasks"])
    except Problem:
        # a change to a task that was only suggested: suggest it again, changed
        earlier = _find_pending(args.get("task", ""), data["pending"])
        if not earlier:
            raise
        body = {**earlier["body"], **_fields(args, data["people"], user_id)}
        if args.get("new_title"):
            body["title"] = _title(args["new_title"])
        project = {"id": earlier["projectId"], "title": earlier["project"]}
        return {**_new_task(project, body, data), "replaces": earlier["id"]}
    wanted = _fields(args, data["people"], user_id)
    if args.get("new_title"):
        wanted["title"] = _title(args["new_title"])
    now = {
        "title": task["title"],
        "description": task["description"],
        "status": task["status"],
        "priority": task["priority"],
        "assigneeId": task["assignee_id"],
        "dueDate": task["due"].date().isoformat() if task["due"] else None,
    }
    body = {k: v for k, v in wanted.items() if v != now[k]}
    if not body:
        raise Problem(f'"{task["title"]}" is already like that.')
    return {
        "type": "update",
        "title": task["title"],
        "projectId": task["project_id"],
        "project": task["project"],
        "taskId": task["id"],
        "changes": [
            {
                "label": _LABELS[k],
                "from": _shown(k, now[k], data["people"]),
                "to": _shown(k, v, data["people"]),
            }
            for k, v in body.items()
        ],
        "body": body,
    }


_KINDS = {"create_tasks": (_create, "tasks"), "update_tasks": (_update, "changes")}


def _requests(calls: list[dict]):
    """Every single change the model asked for, as (builder, arguments)."""
    for call in calls:
        build, list_name = _KINDS.get(call["name"], (None, ""))
        try:
            items = json.loads(call["arguments"] or "{}")[list_name]
        except (ValueError, KeyError, TypeError):
            items = None
        if build and isinstance(items, list):
            yield from ((build, item) for item in items)
        else:
            yield None, None


def propose(
    calls: list[dict], who: dict, question: str, history: list[dict] = ()
) -> tuple[list[dict], list[str]]:
    """Turns the model's tool calls into proposals, plus notes on what failed."""
    workspace_id = who["workspace_id"]
    data = {
        "people": people(workspace_id),
        "projects": projects(workspace_id),
        "tasks": tasks(workspace_id),
        "pending": [
            a
            for message in history
            for a in message.get("actions", [])
            if a["type"] == "create" and a["state"] == "pending"
        ],
    }
    found, problems = [], []
    for build, args in _requests(calls):
        if not build or not isinstance(args, dict):
            problems.append("I could not prepare that change. Please say it another way.")
            continue
        # keep only real text, without outer spaces
        args = {k: v.strip() for k, v in args.items() if isinstance(v, str)}
        if len(found) == MAX_ACTIONS:
            problems.append(f"I can suggest {MAX_ACTIONS} changes at a time. Ask again for the rest.")
            break
        try:
            action = build(args, data, who["user_id"])
            assignee = action["body"].get("assigneeId")
            if assignee and assignee != who["user_id"]:
                _check_name(assignee, data["people"], question)
            found.append({"id": uuid.uuid4().hex, **action, "state": "pending"})
        except Problem as problem:
            if str(problem) not in problems:
                problems.append(str(problem))
    return found, problems


def summary(actions: list[dict], problems: list[str]) -> str:
    """The words shown above the cards. We write them, so they are always true."""
    lines = list(problems)
    if actions:
        count = "this change" if len(actions) == 1 else f"these {len(actions)} changes"
        lines.append(f"Please check {count}. Nothing is saved until you confirm.")
    return "\n".join(lines)


def history_note(actions: list[dict]) -> str:
    """Tells the model, in later turns, what happened to its suggestions."""
    words = {
        "pending": "not confirmed yet, so it is not saved",
        "done": "saved",
        "dismissed": "dismissed by the user",
        "replaced": "replaced by a newer suggestion",
    }
    return "".join(
        f"\n(Suggested to {a['type']} task \"{a['title']}\" in {a['project']}: "
        f"{', '.join(c['label'] + ' ' + c['to'] for c in a['changes']) or 'no other details'}. "
        f"State: {words[a['state']]}.)"
        for a in actions
    )
