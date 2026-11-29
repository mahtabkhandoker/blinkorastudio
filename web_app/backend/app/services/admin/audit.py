"""Writes one row per admin-authenticated read or action.

Called from inside each admin route, using that route's own request-scoped
`db` session (`app.db.session.get_db`), so the audit row commits in the
same transaction as the rest of the request — if the request fails, there
is no dangling "we looked but didn't record it" gap, and if it succeeds,
the audit row is guaranteed to be there too.
"""

from __future__ import annotations

from typing import Any

from fastapi import Request
from sqlalchemy.orm import Session

from app.db.models import AdminAuditLog
from app.services.auth.service import CurrentUser


def _client_ip(request: Request | None) -> str | None:
    if request is None or request.client is None:
        return None
    return request.client.host


def log_action(
    db: Session,
    actor: CurrentUser,
    action: str,
    *,
    resource_type: str | None = None,
    resource_id: str | None = None,
    meta: dict[str, Any] | None = None,
    request: Request | None = None,
) -> None:
    db.add(
        AdminAuditLog(
            actor_user_id=actor.id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            meta=meta or {},
            ip_address=_client_ip(request),
        )
    )
    db.flush()
