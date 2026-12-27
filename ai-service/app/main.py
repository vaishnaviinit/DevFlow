"""The AI assistant API."""

import json
import logging
import time
from collections import defaultdict, deque

import groq
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import config, store
from .auth import member
from .ingest import indexer
from .rag import documents, llm, prompt, snapshot, vectors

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

        history = store.messages(body.conversationId) if body.conversationId else []
        question = body.question.strip()
        yield _event("status", "Searching")
        query = llm.rewrite(question, history)
        live = snapshot.build_snapshot(who)
        wanted = documents.wanted_document(
            query, documents.shared_documents(who["workspace_id"])
        )
        if wanted:
            chunks, note = documents.excerpts(who["workspace_id"], wanted)
            live += f"\n\n{note}"
        else:
            chunks = vectors.search(who["workspace_id"], query)
        messages, sources = prompt.build(question, live, chunks, history)
        yield _event("sources", sources)

        answer = ""
        for piece in llm.stream(messages):
            answer += piece
            yield _event("token", piece)
        if not answer:
            yield _event("error", "The model returned an empty answer. Please try again.")
            return

        conversation_id = store.save_turn(
            body.conversationId, who["workspace_id"], who["user_id"], question, answer, sources
        )
        yield _event("done", {"conversationId": conversation_id})
    except groq.RateLimitError:
        yield _event("error", "The Groq usage limit is reached. Wait a minute and try again.")
    except groq.AuthenticationError:
        yield _event("error", "Groq rejected the API key. Check GROQ_API_KEY in ai-service/.env.")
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


@app.delete("/workspaces/{workspace_id}/conversations/{conversation_id}", status_code=204)
def delete_conversation(conversation_id: str, who: dict = Depends(member)):
    _check_owner(conversation_id, who)
    store.delete_conversation(conversation_id)
