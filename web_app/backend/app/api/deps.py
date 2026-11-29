"""Shared FastAPI dependencies: the authenticated-user resolver and the
CSRF guard, used by every customer-facing mutating route."""

from __future__ import annotations

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.services.auth.csrf import require_csrf as _require_csrf
from app.services.auth.errors import AuthError
from app.services.auth.service import AuthService, CurrentUser, get_auth_service


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    auth_service: AuthService = Depends(get_auth_service),
) -> CurrentUser:
    raw_token = request.cookies.get(settings.session_cookie_name, "")
    return auth_service.resolve_session(db, raw_token)


def require_csrf(request: Request, settings: Settings = Depends(get_settings)) -> None:
    _require_csrf(request, settings)


def require_operator(current_user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    """Gates every admin route. `role` is never settable from any request
    body (see `app/services/auth/service.py::register`), so the only way a
    user ends up here is the controlled provisioning script
    (`scripts/promote_admin.py`) having set it directly in the database."""
    if current_user.role != "operator":
        raise AuthError("FORBIDDEN", "Admin access required.", 403)
    return current_user
