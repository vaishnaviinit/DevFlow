"""The AI assistant API."""

import json
import logging
import time
from collections import defaultdict, deque
from datetime import date
from typing import Literal

import groq
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import config, store
from .auth import member
from .ingest import indexer
from .rag import actions, documents, llm, prompt, snapshot, vectors

log = logging.getLogger("assistant")

app = FastAPI(title="DevFlow AI assistant")
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=config.MAX_QUESTION_CHARS)
    conversationId: str | None = None
    today: date | None = None  # the date where the user is


class ActionState(BaseModel):
    state: Literal["done", "dismissed"]


_recent_questions: dict[str, deque] = defaultdict(deque)


def _limit(user_id: str):
    times = _recent_questions[user_id]
    now = time.monotonic()
    while times and now - times[0] > 60:
        times.popleft()
    if len(times) >= config.QUESTIONS_PER_MINUTE:
        raise HTTPException(429, "Too many questions, wait a minute")
    times.append(now)


def _check_owner(conversation_id: str, who: dict):
    if not store.owns(conversation_id, who["workspace_id"], who["user_id"]):
        raise HTTPException(404, "Conversation not found")


def _event(name: str, data) -> str:
    return f"event: {name}\ndata: {json.dumps(data)}\n\n"


def _answer(body: Question, who: dict):
    """Sends progress and the answer to the browser piece by piece."""
    try:
        yield _event("status", "Reading your workspace")
        indexer.sync(who["workspace_id"])
        if indexer.pending(who["workspace_id"]):
            yield _event("status", "Reading scanned files")
            indexer.wait(who["workspace_id"], config.OCR_WAIT_SECONDS)
        reading = indexer.pending(who["workspace_id"])

        history = store.messages(body.conversationId) if body.conversationId else []
        question = body.question.strip()
        yield _event("status", "Searching")
        query = llm.rewrite(question, history)
        live = snapshot.build_snapshot(who, body.today)
        wanted = documents.wanted_document(
            query, documents.shared_documents(who["workspace_id"])
        )
        if reading:
            names = ", ".join(sorted(reading.values())[:5])
            live += f"\nStill being read, so not fully searchable yet: {names}"
        if wanted:
            chunks, note = documents.excerpts(
                who["workspace_id"], wanted, f"file:{wanted['id']}" in reading
            )
            live += f"\n\n{note}"
        else:
            chunks = vectors.search(who["workspace_id"], query)
        messages, sources = prompt.build(question, live, chunks, history)
        yield _event("sources", sources)

        answer = ""
        calls: list[dict] = []
        for piece in llm.stream(messages, actions.TOOLS, calls):
            answer += piece
            yield _event("token", piece)
        if reading and answer:
            # the model does not always say this, so we do
            names = ", ".join(sorted(reading.values())[:3])
            note = f"\n\n(Still reading {names}. Ask again in a few minutes to include it.)"
            answer += note
            yield _event("token", note)
        proposed = []
        if calls:
            proposed, problems = actions.propose(calls, who, question, history)
            note = ("\n\n" if answer else "") + actions.summary(proposed, problems)
            answer += note
            yield _event("token", note)
            yield _event("actions", proposed)
        if not answer:
            yield _event("error", "The model returned an empty answer. Please try again.")
            return

        conversation_id = store.save_turn(
            body.conversationId,
            who["workspace_id"],
            who["user_id"],
            question,
            answer,
            sources,
            proposed,
        )
        for action in proposed:
            if "replaces" in action:
                store.set_action_state(conversation_id, action["replaces"], "replaced")
        yield _event("done", {"conversationId": conversation_id})
    except groq.RateLimitError:
        yield _event("error", "The Groq usage limit is reached. Wait a minute and try again.")
    except groq.AuthenticationError:
        yield _event("error", "Groq rejected the API key. Check GROQ_API_KEY in ai-service/.env.")
    except groq.APIError as error:
        log.warning("Groq error: %s", error)
        if "tool" in str(error).lower():  # the model wrote a broken tool call
            yield _event("error", "I could not prepare that change. Please say it another way.")
        else:
            yield _event("error", "Groq had a problem. Please try again.")
    except Exception:
        log.exception("could not answer")
        yield _event("error", "Something went wrong. Check the AI service terminal.")


@app.get("/health")
def health():
    return {"status": "ok", "groqKeySet": bool(config.GROQ_API_KEY)}


@app.post("/workspaces/{workspace_id}/chat")
def chat(body: Question, who: dict = Depends(member)):
    if not config.GROQ_API_KEY:
        raise HTTPException(503, "Add GROQ_API_KEY to ai-service/.env and restart the AI service")
    if not body.question.strip():
        raise HTTPException(422, "Ask a question")
    if body.conversationId:
        _check_owner(body.conversationId, who)
    _limit(who["user_id"])
    return StreamingResponse(
        _answer(body, who),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/workspaces/{workspace_id}/index")
def index(who: dict = Depends(member)):
    return indexer.sync(who["workspace_id"])


@app.get("/workspaces/{workspace_id}/conversations")
def list_conversations(who: dict = Depends(member)):
    return store.conversations(who["workspace_id"], who["user_id"])


@app.get("/workspaces/{workspace_id}/conversations/{conversation_id}")
def read_conversation(conversation_id: str, who: dict = Depends(member)):
    _check_owner(conversation_id, who)
    return store.messages(conversation_id)


@app.post(
    "/workspaces/{workspace_id}/conversations/{conversation_id}/actions/{action_id}",
    status_code=204,
)
def set_action_state(
    body: ActionState, conversation_id: str, action_id: str, who: dict = Depends(member)
):
    _check_owner(conversation_id, who)
    if not store.set_action_state(conversation_id, action_id, body.state):
        raise HTTPException(404, "Suggestion not found")


@app.delete("/workspaces/{workspace_id}/conversations/{conversation_id}", status_code=204)
def delete_conversation(conversation_id: str, who: dict = Depends(member)):
    _check_owner(conversation_id, who)
    store.delete_conversation(conversation_id)
