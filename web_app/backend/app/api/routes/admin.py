"""Operator-only admin dashboard API (P0.6).

Every route here requires `require_operator` (a real session cookie whose
user has `role == "operator"` — never settable by a client) and writes one
`admin_audit_log` row per call. There is no mutating route in this file by
design: the P0.6 brief scopes this milestone to visibility (overview,
search, order detail, internal prompts/flags), not manual order editing,
video generation or delivery.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import require_operator
from app.db.session import get_db
from app.models.admin import (
    AdminOrderDetailView,
    AdminOrderListView,
    AdminOverviewView,
    OrderSortField,
    SortDirection,
)
from app.models.orders import Channel, OrderStatus
from app.services.admin.audit import log_action
from app.services.admin.service import get_admin_service
from app.services.auth.service import CurrentUser

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/overview", response_model=AdminOverviewView)
def get_overview(
    request: Request,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_operator),
) -> AdminOverviewView:
    result = get_admin_service().overview(db)
    log_action(db, current_user, "admin.overview.view", request=request)
    return result


@router.get("/orders", response_model=AdminOrderListView)
def list_orders(
    request: Request,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: str | None = Query(default=None, max_length=200),
    status: list[OrderStatus] | None = Query(default=None),
    channel: Channel | None = Query(default=None),
    flagged: bool | None = Query(default=None),
    sort_by: OrderSortField = Query(default="updated_at"),
    sort_dir: SortDirection = Query(default="desc"),
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_operator),
) -> AdminOrderListView:
    result = get_admin_service().list_orders(
        db,
        page=page,
        page_size=page_size,
        search=search,
        status=status,
        channel=channel,
        flagged=flagged,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    log_action(
        db,
        current_user,
        "admin.orders.list",
        meta={
            "page": page,
            "page_size": page_size,
            "search": search,
            "status": status,
            "channel": channel,
            "flagged": flagged,
            "sort_by": sort_by,
            "sort_dir": sort_dir,
        },
        request=request,
    )
    return result


@router.get("/orders/{order_id}", response_model=AdminOrderDetailView)
def get_order_detail(
    order_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_operator),
) -> AdminOrderDetailView:
    result = get_admin_service().order_detail(db, order_id)
    log_action(db, current_user, "admin.orders.view", resource_type="order", resource_id=order_id, request=request)
    return result


@router.get("/orders/{order_id}/assets/{asset_id}/content")
def get_order_asset_content(
    order_id: str,
    asset_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_operator),
) -> FileResponse:
    path, mime_type = get_admin_service().asset_file(db, order_id, asset_id)
    log_action(
        db,
        current_user,
        "admin.orders.asset_view",
        resource_type="order",
        resource_id=order_id,
        meta={"asset_id": asset_id},
        request=request,
    )
    return FileResponse(path, media_type=mime_type, headers={"X-Content-Type-Options": "nosniff"})
