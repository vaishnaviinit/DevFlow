"""SQLite: what is already indexed, and the assistant conversations."""

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

from . import config

_SCHEMA = """
CREATE TABLE IF NOT EXISTS indexed (
  workspace_id TEXT, source_id TEXT, version TEXT, title TEXT, chunks INTEGER, problem TEXT,
  PRIMARY KEY (workspace_id, source_id)
);
CREATE TABLE IF NOT EXISTS conversation (
  id TEXT PRIMARY KEY, workspace_id TEXT, user_id TEXT, title TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS message (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT REFERENCES conversation(id) ON DELETE CASCADE,
  role TEXT, content TEXT, sources TEXT, actions TEXT
);
"""


@contextmanager
def _db():
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(config.DATA_DIR / "assistant.db", timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.executescript(_SCHEMA)
    # databases made before task actions do not have this column yet
    if "actions" not in [c["name"] for c in connection.execute("PRAGMA table_info(message)")]:
        connection.execute("ALTER TABLE message ADD COLUMN actions TEXT")
    try:
        with connection:  # commits, or rolls back on an error
            yield connection
    finally:
        connection.close()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---- index state ----


def indexed(workspace_id: str) -> dict[str, dict]:
    with _db() as db:
        rows = db.execute("SELECT * FROM indexed WHERE workspace_id = ?", (workspace_id,))
        return {r["source_id"]: dict(r) for r in rows}


def save_indexed(workspace_id, source_id, version, title, chunks, problem=None):
    with _db() as db:
        db.execute(
            "INSERT OR REPLACE INTO indexed VALUES (?, ?, ?, ?, ?, ?)",
            (workspace_id, source_id, version, title, chunks, problem),
        )


def forget_indexed(workspace_id, source_id):
    with _db() as db:
        db.execute(
            "DELETE FROM indexed WHERE workspace_id = ? AND source_id = ?",
            (workspace_id, source_id),
        )


# ---- conversations (each one belongs to a single user) ----


def conversations(workspace_id: str, user_id: str) -> list[dict]:
    with _db() as db:
        rows = db.execute(
            "SELECT id, title, updated_at FROM conversation "
            "WHERE workspace_id = ? AND user_id = ? ORDER BY updated_at DESC LIMIT 30",
            (workspace_id, user_id),
        )
        return [dict(r) for r in rows]


def owns(conversation_id: str, workspace_id: str, user_id: str) -> bool:
    with _db() as db:
        return bool(
            db.execute(
                "SELECT 1 FROM conversation WHERE id = ? AND workspace_id = ? AND user_id = ?",
                (conversation_id, workspace_id, user_id),
            ).fetchone()
        )


def messages(conversation_id: str) -> list[dict]:
    with _db() as db:
        rows = db.execute(
            "SELECT role, content, sources, actions FROM message WHERE conversation_id = ? ORDER BY id",
            (conversation_id,),
        )
        return [
            {
                "role": r["role"],
                "content": r["content"],
                "sources": json.loads(r["sources"]),
                "actions": json.loads(r["actions"] or "[]"),
            }
            for r in rows
        ]


def save_turn(
    conversation_id, workspace_id, user_id, question, answer, sources, actions=()
) -> str:
    """Saves a question with its answer. Makes a new conversation if needed."""
    with _db() as db:
        if not conversation_id:
            conversation_id = uuid.uuid4().hex
            db.execute(
                "INSERT INTO conversation VALUES (?, ?, ?, ?, ?)",
                (conversation_id, workspace_id, user_id, question[:80], _now()),
            )
        else:
            db.execute(
                "UPDATE conversation SET updated_at = ? WHERE id = ?", (_now(), conversation_id)
            )
        db.executemany(
            "INSERT INTO message (conversation_id, role, content, sources, actions) "
            "VALUES (?, ?, ?, ?, ?)",
            [
                (conversation_id, "user", question, "[]", "[]"),
                (conversation_id, "assistant", answer, json.dumps(sources), json.dumps(list(actions))),
            ],
        )
    return conversation_id


def set_action_state(conversation_id: str, action_id: str, state: str) -> bool:
    """Remembers that a suggestion was saved or dismissed."""
    with _db() as db:
        rows = db.execute(
            "SELECT id, actions FROM message WHERE conversation_id = ?", (conversation_id,)
        ).fetchall()
        for row in rows:
            actions = json.loads(row["actions"] or "[]")
            for action in actions:
                if action["id"] == action_id:
                    action["state"] = state
                    db.execute(
                        "UPDATE message SET actions = ? WHERE id = ?", (json.dumps(actions), row["id"])
                    )
                    return True
    return False


def delete_conversation(conversation_id: str):
    with _db() as db:
        db.execute("DELETE FROM conversation WHERE id = ?", (conversation_id,))
