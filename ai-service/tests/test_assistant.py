"""End to end with real embedding models. Only the database and Groq are fake."""

import time
from datetime import datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient

from app import config, db, main
from app.ingest import indexer
from app.ingest.chunker import Section
from app.ingest.sources import Source
from app.rag import documents, llm, prompt, snapshot, vectors
from app.tokens import llm_count

DOCS = {
    "deploy": "We deploy the backend to Render and the website to Vercel.",
    "lunch": "The team lunch is on Friday at the noodle place.",
    "bug": "Login fails with error ERR_4471 when the refresh token has expired.",
}


def sources_for(names):
    return [
        Source(n, "chat", n, "/x", DOCS[n], lambda n=n: [Section(DOCS[n])]) for n in names
    ]


@pytest.fixture
def workspace(monkeypatch):
    names = list(DOCS)
    monkeypatch.setattr(indexer, "load_sources", lambda _: sources_for(names))
    return names


def test_search_finds_meaning_and_exact_words(workspace):
    indexer.sync("w1")
    assert vectors.search("w1", "where is our server hosted?")[0]["source_id"] == "deploy"
    assert vectors.search("w1", "ERR_4471")[0]["source_id"] == "bug"


def test_workspaces_are_separate_and_deletes_are_removed(workspace):
    indexer.sync("w2")
    assert vectors.search("other", "where do we deploy?") == []
    workspace.remove("deploy")
    assert indexer.sync("w2")["removed"] == 1
    assert all(r["source_id"] != "deploy" for r in vectors.search("w2", "where do we deploy?"))


def test_prompt_stays_inside_the_budget():
    chunk = {"kind": "chat", "title": "t", "location": "", "link": "/", "text": "data " * 900}
    history = [{"role": "user", "content": "earlier " * 500}] * 6
    messages, listed = prompt.build("q", "live " * 800, [chunk] * 8, history)
    assert sum(llm_count(m["content"]) for m in messages) <= config.MAX_INPUT_TOKENS
    assert 0 < len(listed) < 8


def test_snapshot_marks_overdue_and_says_when_cut(monkeypatch):
    old = datetime.now() - timedelta(days=3)
    task = dict(title="Fix login", status="TODO", priority="HIGH", due=old,
                assignee_id="u1", assignee="Asha", project="Web")
    monkeypatch.setattr(snapshot, "open_tasks", lambda _: [dict(task) for _ in range(300)])
    monkeypatch.setattr(snapshot, "project_counts", lambda _: [])
    monkeypatch.setattr(snapshot, "shared_documents", lambda _: [])
    monkeypatch.setattr(snapshot, "people", lambda _: [])
    who = dict(workspace_id="w", user_id="u1", workspace="W", name="Asha", username="a", role="OWNER")
    text = snapshot.build_snapshot(who)
    assert "OVERDUE" in text and "list cut" in text
    assert llm_count(text) <= config.SNAPSHOT_TOKENS + 50


def token(user="u1"):
    claims = {"sub": user, "exp": int(time.time()) + 60}
    return {"Authorization": f"Bearer {jwt.encode(claims, config.JWT_SECRET, 'HS256')}"}


def test_chat_api(monkeypatch, workspace):
    who = dict(workspace="W", role="OWNER", name="Asha", username="asha")
    monkeypatch.setattr(db, "membership", lambda w, u: who if u in ("u1", "u2") else None)
    monkeypatch.setattr(snapshot, "open_tasks", lambda _: [])
    monkeypatch.setattr(snapshot, "project_counts", lambda _: [])
    monkeypatch.setattr(snapshot, "shared_documents", lambda _: [])
    monkeypatch.setattr(snapshot, "people", lambda _: [])
    monkeypatch.setattr(documents, "shared_documents", lambda _: [])
    monkeypatch.setattr(llm, "stream", lambda *_: iter(["Render ", "[1]"]))
    monkeypatch.setattr(llm, "rewrite", lambda q, _: q)
    monkeypatch.setattr(config, "GROQ_API_KEY", "fake")
    client = TestClient(main.app)
    url = "/workspaces/w3/chat"
    body = {"question": "where do we deploy?"}

    assert client.post(url, json=body).status_code == 401
    assert client.post(url, json=body, headers=token("stranger")).status_code == 403
    reply = client.post(url, json=body, headers=token())
    assert "event: done" in reply.text and "Render " in reply.text

    mine = client.get("/workspaces/w3/conversations", headers=token()).json()
    one = f"/workspaces/w3/conversations/{mine[0]['id']}"
    assert len(client.get(one, headers=token()).json()) == 2
    # another member cannot read or continue my conversation
    assert client.get(one, headers=token("u2")).status_code == 404
    assert client.post(url, json={**body, "conversationId": mine[0]["id"]},
                       headers=token("u2")).status_code == 404
    assert client.delete(one, headers=token()).status_code == 204


FILES = [{"id": "2", "name": "BASIC (1).pdf"}, {"id": "1", "name": "Launch plan.docx"}]


@pytest.mark.parametrize("question, expected", [
    ("Summarise the latest shared document", "2"),
    ("describe the pdf", "2"),
    ("what is the basic pdf about?", "2"),
    ("give me an overview of the launch plan", "1"),
    ("describe the decoders in the pdf", None),  # a topic: search instead
    ("what is mongodb", None),
    ("explain basic sql", None),
])
def test_which_questions_want_a_whole_document(question, expected):
    found = documents.wanted_document(question, FILES)
    assert (found and found["id"]) == expected


def test_excerpts_cover_the_whole_document(monkeypatch):
    pages = [f"Page number {n} talks about topic {n}. " * 30 for n in range(60)]
    source = Source("file:big", "document", "big.pdf", "/", "1",
                    lambda: [Section(text, f"page {n}") for n, text in enumerate(pages)])
    monkeypatch.setattr(indexer, "load_sources", lambda _: [source])
    indexer.sync("w4")

    chunks, note = documents.excerpts("w4", {"id": "big", "name": "big.pdf"})
    numbers = [int(c["location"].split()[1]) for c in chunks]
    assert len(chunks) == documents.EXCERPTS
    assert numbers == sorted(numbers) and numbers[0] == 0 and numbers[-1] == 59
    _, listed = prompt.build("summarise", note, chunks, [])
    assert len(listed) == documents.EXCERPTS  # all of them fit in the budget
