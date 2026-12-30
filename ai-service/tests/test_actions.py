"""Task suggestions. The database and Groq are fake."""

import json
import sqlite3
import time
from datetime import datetime

import jwt
import pytest
from fastapi.testclient import TestClient

from app import config, db, main, store
from app.ingest import indexer
from app.rag import actions, documents, llm, prompt, snapshot

PEOPLE = [
    {"id": "u1", "name": "Asha Rao", "username": "asha"},
    {"id": "u2", "name": "Ravi Kumar", "username": "ravik"},
    {"id": "u3", "name": "Ravi Shah", "username": "ravish"},
]
PROJECTS = [{"id": "p1", "title": "Website"}, {"id": "p2", "title": "Mobile app"}]


def task(id, title, project="p1", **more):
    name = next(p["title"] for p in PROJECTS if p["id"] == project)
    values = dict(description=None, status="TODO", priority="MEDIUM", due=None, assignee_id=None)
    return {"id": id, "title": title, "project_id": project, "project": name, **values, **more}


TASKS = [
    task("t1", "Fix login bug", due=datetime(2026, 1, 5)),
    task("t2", "Write docs"),
    task("t3", "Write docs", "p2"),
]
WHO = dict(workspace_id="w", user_id="u1")


@pytest.fixture(autouse=True)
def records(monkeypatch):
    monkeypatch.setattr(actions, "people", lambda _: PEOPLE)
    monkeypatch.setattr(actions, "projects", lambda _: PROJECTS)
    monkeypatch.setattr(actions, "tasks", lambda _: TASKS)


def call(name, *items):
    key = "tasks" if name == "create_tasks" else "changes"
    return {"name": name, "arguments": json.dumps({key: list(items)})}


def run(name, question="", **args):
    return actions.propose([call(name, args)], WHO, question)


def test_create_matches_names_to_ids():
    [made], problems = run(
        "create_tasks", title="Add dark mode", project="web", priority="high",
        assignee="@ravik", due_date="2026-02-01", status=None,
    )
    assert not problems and made["state"] == "pending"
    assert made["body"] == {
        "projectId": "p1", "title": "Add dark mode", "priority": "HIGH",
        "assigneeId": "u2", "dueDate": "2026-02-01",
    }
    assert {"label": "Assignee", "to": "Ravi Kumar"} in made["changes"]


def test_update_sends_only_what_changes():
    [made], _ = run(
        "update_tasks", task="login", status="in progress", priority="MEDIUM",
        assignee="me", due_date="none",
    )
    assert made["taskId"] == "t1"
    assert made["body"] == {"status": "IN_PROGRESS", "assigneeId": "u1", "dueDate": None}
    assert {"label": "Due date", "from": "2026-01-05", "to": "None"} in made["changes"]


@pytest.mark.parametrize("name, args, words", [
    ("create_tasks", {"title": "New thing"}, "Which project"),
    ("create_tasks", {"title": "x", "project": "Website"}, "2 to 200"),
    ("create_tasks", {"title": "New", "project": "Website", "assignee": "Ravi"}, "which member"),
    ("create_tasks", {"title": "New", "project": "Website", "due_date": "soon"}, "date"),
    ("update_tasks", {"task": "Write docs", "status": "DONE"}, "More than one task"),
    ("update_tasks", {"task": "Buy milk", "status": "DONE"}, "could not find"),
    ("update_tasks", {"task": "Fix login bug", "priority": "urgent"}, "not a priority"),
    ("update_tasks", {"task": "Fix login bug", "status": "TODO"}, "already"),
    ("delete_tasks", {"task": "Fix login bug"}, "could not prepare"),
])
def test_unclear_requests_give_a_note_and_no_card(name, args, words):
    made, problems = run(name, **args)
    assert made == [] and words in problems[0]


def test_same_title_is_settled_by_the_project():
    [made], _ = run("update_tasks", task="Write docs", project="Mobile", status="DONE")
    assert made["taskId"] == "t3"


def test_broken_arguments_and_the_limit():
    for arguments in ("{oops", "[]", '{"tasks": "x"}', '{"tasks": [5]}'):
        made, problems = actions.propose([{"name": "create_tasks", "arguments": arguments}], WHO, "")
        assert made == [] and problems
    item = {"title": "Task", "project": "Website"}
    made, problems = actions.propose([call("create_tasks", *[item] * 12)], WHO, "")
    assert len(made) == actions.MAX_ACTIONS and len(problems) == 1


@pytest.mark.parametrize("question, clear", [
    ("give the docs task to Ravi", False),
    ("give the docs task to Ravi Kumar", True),
    ("give the docs task to @ravik", True),
])
def test_two_people_with_one_first_name(question, clear):
    made, problems = run("update_tasks", question, task="Fix login bug", assignee="ravik")
    assert bool(made) is clear
    assert clear or "Which Ravi" in problems[0]


def test_chat_suggests_and_remembers_the_choice(monkeypatch):
    who = dict(workspace="W", role="MEMBER", name="Asha", username="asha")
    monkeypatch.setattr(db, "membership", lambda w, u: who if u in ("u1", "u2") else None)
    monkeypatch.setattr(indexer, "load_sources", lambda _: [])
    monkeypatch.setattr(snapshot, "build_snapshot", lambda *_: "Today: Monday")
    monkeypatch.setattr(documents, "shared_documents", lambda _: [])
    monkeypatch.setattr(llm, "rewrite", lambda q, _: q)
    monkeypatch.setattr(config, "GROQ_API_KEY", "fake")
    seen = []

    def fake(messages, tools, calls):
        seen.append(messages)
        calls.append(call("update_tasks", {"task": "Fix login bug", "status": "DONE"}))
        return iter([])

    monkeypatch.setattr(llm, "stream", fake)
    client = TestClient(main.app)

    def headers(user):
        claims = {"sub": user, "exp": int(time.time()) + 60}
        return {"Authorization": f"Bearer {jwt.encode(claims, config.JWT_SECRET, 'HS256')}"}

    url = "/workspaces/wa/chat"
    reply = client.post(url, json={"question": "mark the login bug done"}, headers=headers("u1"))
    assert "event: actions" in reply.text and "Nothing is saved" in reply.text

    talk = client.get("/workspaces/wa/conversations", headers=headers("u1")).json()[0]["id"]
    one = f"/workspaces/wa/conversations/{talk}"
    action = client.get(one, headers=headers("u1")).json()[1]["actions"][0]
    mark = f"{one}/actions/{action['id']}"
    # only my own conversation, and only known states
    assert client.post(mark, json={"state": "done"}, headers=headers("u2")).status_code == 404
    assert client.post(mark, json={"state": "maybe"}, headers=headers("u1")).status_code == 422
    assert client.post(f"{one}/actions/nope", json={"state": "done"}, headers=headers("u1")).status_code == 404
    assert client.post(mark, json={"state": "done"}, headers=headers("u1")).status_code == 204
    assert client.get(one, headers=headers("u1")).json()[1]["actions"][0]["state"] == "done"

    client.post(url, json={"question": "thanks", "conversationId": talk}, headers=headers("u1"))
    assert any("State: saved" in m["content"] for m in seen[-1])


def test_changing_a_suggestion_replaces_it():
    [first], _ = run("create_tasks", title="Add a footer", project="Website", assignee="me")
    history = [{"actions": [first]}]
    for name, item in (
        ("update_tasks", {"task": "add a footer", "priority": "LOW"}),
        ("create_tasks", {"title": "Add a footer", "project": "Website", "priority": "LOW"}),
    ):
        [second], problems = actions.propose([call(name, item)], WHO, "", history)
        assert not problems and second["type"] == "create"
        assert second["replaces"] == first["id"] and second["body"]["priority"] == "LOW"
    # once it is answered it is no longer replaced
    [again], _ = actions.propose(
        [call("create_tasks", {"title": "Add a footer", "project": "Website"})],
        WHO, "", [{"actions": [{**first, "state": "done"}]}],
    )
    assert "replaces" not in again


def test_history_note_counts_against_the_budget():
    note = {"type": "create", "title": "T", "project": "P", "changes": [], "state": "pending"}
    history = [{"role": "assistant", "content": "ok", "actions": [note]}]
    messages, _ = prompt.build("q", "live", [], history)
    assert "not confirmed yet" in messages[1]["content"]


def test_old_conversation_database_gets_the_new_column(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    old = sqlite3.connect(tmp_path / "assistant.db")
    old.execute("CREATE TABLE message (id INTEGER PRIMARY KEY, conversation_id TEXT, "
                "role TEXT, content TEXT, sources TEXT)")
    old.execute("INSERT INTO message VALUES (1, 'c', 'assistant', 'hi', '[]')")
    old.commit()
    old.close()
    assert store.messages("c")[0]["actions"] == []
