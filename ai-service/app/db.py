"""Read-only access to the DevFlow database. We never write to it."""

import psycopg
from psycopg.rows import dict_row

from . import config


def query(sql: str, *params) -> list[dict]:
    with psycopg.connect(
        config.DATABASE_URL,
        row_factory=dict_row,
        options="-c default_transaction_read_only=on",
        connect_timeout=5,
    ) as connection:
        return connection.execute(sql, params).fetchall()


def membership(workspace_id: str, user_id: str) -> dict | None:
    """The same rule as the backend: the workspace exists and you are in it."""
    rows = query(
        """
        SELECT w.name AS workspace, m.role::text AS role, u.name, u.username
        FROM "Workspace" w
        JOIN "WorkspaceMember" m ON m."workspaceId" = w.id
        JOIN "User" u ON u.id = m."userId"
        WHERE w.id = %s AND m."userId" = %s AND w."deletedAt" IS NULL
        """,
        workspace_id,
        user_id,
    )
    return rows[0] if rows else None
