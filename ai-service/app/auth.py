"""Uses the same login token as the Node backend."""

import jwt
from fastapi import Depends, Header, HTTPException

from . import config, db


def current_user(authorization: str = Header(default="")) -> str:
    if not authorization.startswith("Bearer ") or not config.JWT_SECRET:
        raise HTTPException(401, "Authentication token missing")
    try:
        payload = jwt.decode(
            authorization[7:].strip(),
            config.JWT_SECRET,
            algorithms=["HS256"],
            options={"require": ["sub", "exp"]},
        )
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid or expired token")
    return str(payload["sub"])


def member(workspace_id: str, user_id: str = Depends(current_user)) -> dict:
    found = db.membership(workspace_id, user_id)
    if not found:
        raise HTTPException(403, "You are not a member of this workspace")
    return {**found, "user_id": user_id, "workspace_id": workspace_id}
