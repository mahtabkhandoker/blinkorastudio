"""Read-side queries backing the admin dashboard.

Unlike the customer-facing `OrderService`, this talks to the `orders` and
`users` Postgres tables directly (joined, searched, sorted and paginated
at the database) instead of going through the pluggable `OrderRepository`
abstraction: the admin dashboard's objective is explicitly "backed by the
existing FastAPI and PostgreSQL infrastructure", and pagination/search
over an in-memory or JSON-file store would not reflect a real deployment.
`ORDER_STORE` must be `postgres` for this service to see any rows — the
same requirement the P0.5 README already states for production.
"""

from __future__ import annotations

import math
from pathlib import Path

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import OrderRecord, User
from app.models.admin import (
    AdminCustomerView,
    AdminEventView,
    AdminGenerationShotView,
    AdminGenerationView,
    AdminOrderDetailView,
    AdminOrderListView,
    AdminOrderSummaryView,
    AdminOverviewView,
    AdminPagination,
    AdminPlanView,
    AdminShotPromptView,
)
from app.models.orders import AnsweredView, AssetView, Order
from app.services.admin.flags import FLAGGED_SQL, compute_flags, is_flagged
from app.services.assets.intake import LocalAssetStorage
from app.services.orders import texts
from app.services.orders.catalog import QUESTIONS
from app.services.orders.errors import OrderError
from app.services.orders.plan_builder import shot_negative_prompt, shot_prompt
from app.services.orders.questions import display_value, question_view
from app.services.orders.service import get_order_service

_SORT_COLUMNS = {
    "created_at": OrderRecord.created_at,
    "updated_at": OrderRecord.updated_at,
    "status": OrderRecord.status,
    "number": OrderRecord.number,
}

_PENDING_STATUSES = ("DRAFT", "PLAN_READY")


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _to_order(row: OrderRecord) -> Order:
    return Order.model_validate(row.data)


def _customer_view(user: User) -> AdminCustomerView:
    return AdminCustomerView(id=user.id, email=user.email, display_name=user.display_name, created_at=user.created_at)


def _title(order: Order) -> str:
    for code in ("Q2", "SQ2"):
        value = order.answer(code)
        if value:
            return value
    category = order.answer("Q1")
    if category:
        return display_value(order, "Q1", category, "en")
    return order.number


def _asset_view(order: Order, asset) -> AssetView:
    message = texts.asset_warning_text(asset.warning_code, "en") if asset.purpose == "product" else None
    return AssetView(
        id=asset.id,
        purpose=asset.purpose,
        filename=asset.filename,
        width=asset.width,
        height=asset.height,
        status=asset.status,
        warning_code=asset.warning_code,
        message=message,
        usable=asset.usable,
        content_path=f"/api/admin/orders/{order.id}/assets/{asset.id}/content",
    )


def _answered_views(order: Order) -> list[AnsweredView]:
    views = []
    for code, answer in sorted(order.answers.items()):
        if code not in QUESTIONS:
            continue
        views.append(
            AnsweredView(
                code=code,
                question=question_view(order, code, "en"),
                value=answer.value,
                display=display_value(order, code, answer.value, "en"),
                source=answer.source,
                editable=False,
            )
        )
    return views


def _plan_view(order: Order) -> AdminPlanView | None:
    plan = order.plan
    if plan is None:
        return None
    return AdminPlanView(
        revision=plan.revision,
        kind=plan.kind,
        group=plan.group,
        scenario=plan.scenario,
        variant=plan.variant,
        category=plan.category,
        product_description=plan.product_description,
        group_answers=plan.group_answers,
        format=plan.format,
        aspect_ratio=plan.aspect_ratio,
        deliverables=plan.deliverables,
        operator_flags=plan.operator_flags,
        shots=[
            AdminShotPromptView(
                index=shot.index,
                role=shot.role,
                template_id=shot.template_id,
                prompt=shot_prompt(shot),
                negative_prompt=shot_negative_prompt(shot),
                change_note=shot.change_note,
                generates_video=shot.generates_video,
            )
            for shot in plan.shots
        ],
    )


def _generation_view(order: Order) -> AdminGenerationView | None:
    generation = order.generation
    if generation is None:
        return None
    return AdminGenerationView(
        id=generation.id,
        status=generation.status,
        provider=generation.provider,
        simulated=generation.simulated,
        plan_revision=generation.plan_revision,
        shots=[
            AdminGenerationShotView(
                shot_index=s.shot_index, template_id=s.template_id, status=s.status, tries=s.tries, error=s.error
            )
            for s in generation.shots
        ],
        submitted_at=generation.submitted_at,
        completed_at=generation.completed_at,
    )


class AdminService:
    def overview(self, db: Session) -> AdminOverviewView:
        rows = db.execute(select(OrderRecord.status, func.count()).group_by(OrderRecord.status)).all()
        by_status = {status: count for status, count in rows}
        total = sum(by_status.values())
        pending = sum(by_status.get(s, 0) for s in _PENDING_STATUSES)
        flagged = db.execute(
            select(func.count()).select_from(OrderRecord).where(text(FLAGGED_SQL))
        ).scalar_one()
        return AdminOverviewView(
            total_orders=total,
            pending_orders=pending,
            confirmed_orders=by_status.get("CONFIRMED", 0),
            generating_orders=by_status.get("GENERATING", 0),
            generated_orders=by_status.get("GENERATED", 0),
            failed_orders=by_status.get("FAILED", 0),
            flagged_orders=flagged,
            by_status=by_status,
            simulated_generation=get_order_service().provider_is_simulated(),
        )

    def list_orders(
        self,
        db: Session,
        *,
        page: int,
        page_size: int,
        search: str | None,
        status: list[str] | None,
        channel: str | None,
        flagged: bool | None,
        sort_by: str,
        sort_dir: str,
    ) -> AdminOrderListView:
        query = select(OrderRecord, User).join(User, OrderRecord.owner_user_id == User.id)
        count_query = select(func.count()).select_from(OrderRecord).join(User, OrderRecord.owner_user_id == User.id)

        if status:
            query = query.where(OrderRecord.status.in_(status))
            count_query = count_query.where(OrderRecord.status.in_(status))
        if channel:
            query = query.where(OrderRecord.channel == channel)
            count_query = count_query.where(OrderRecord.channel == channel)
        if flagged is not None:
            clause = text(FLAGGED_SQL) if flagged else text(f"NOT {FLAGGED_SQL}")
            query = query.where(clause)
            count_query = count_query.where(clause)
        if search:
            like = f"%{_escape_like(search.lower())}%"
            search_clause = (
                func.lower(OrderRecord.number).like(like)
                | func.lower(User.email).like(like)
                | func.lower(User.display_name).like(like)
                | func.lower(func.coalesce(OrderRecord.data["answers"]["Q2"]["value"].astext, "")).like(like)
                | func.lower(func.coalesce(OrderRecord.data["answers"]["SQ2"]["value"].astext, "")).like(like)
            )
            query = query.where(search_clause)
            count_query = count_query.where(search_clause)

        total = db.execute(count_query).scalar_one()
        sort_column = _SORT_COLUMNS[sort_by]
        sort_column = sort_column.asc() if sort_dir == "asc" else sort_column.desc()
        query = query.order_by(sort_column).limit(page_size).offset((page - 1) * page_size)

        items = []
        for row, user in db.execute(query).all():
            order = _to_order(row)
            order_flags = compute_flags(order)
            items.append(
                AdminOrderSummaryView(
                    id=order.id,
                    number=order.number,
                    title=_title(order),
                    status=order.status,
                    channel=order.channel,
                    format=order.format,
                    customer=_customer_view(user),
                    flagged=is_flagged(order),
                    flag_count=len(order_flags),
                    created_at=order.created_at,
                    updated_at=order.updated_at,
                )
            )

        total_pages = max(math.ceil(total / page_size), 1) if total else 0
        return AdminOrderListView(
            items=items,
            pagination=AdminPagination(page=page, page_size=page_size, total=total, total_pages=total_pages),
        )

    def order_detail(self, db: Session, order_id: str) -> AdminOrderDetailView:
        row = db.get(OrderRecord, order_id)
        if row is None:
            raise OrderError("ORDER_NOT_FOUND", "This order does not exist on the server.", 404)
        user = db.get(User, row.owner_user_id)
        if user is None:
            raise OrderError("ORDER_NOT_FOUND", "This order does not exist on the server.", 404)

        order = _to_order(row)
        service = get_order_service()
        photos = [_asset_view(order, a) for a in order.product_assets(usable_only=False)]
        logo = order.logo_asset()
        return AdminOrderDetailView(
            id=order.id,
            number=order.number,
            title=_title(order),
            channel=order.channel,
            locale=order.locale,
            status=order.status,
            format=order.format,
            customer=_customer_view(user),
            photos=photos,
            logo=_asset_view(order, logo) if logo else None,
            answered=_answered_views(order),
            plan=_plan_view(order),
            generation=_generation_view(order),
            flags=compute_flags(order),
            order_line=service.order_line(order),
            confirmation_history=[AdminEventView(at=e.at, type=e.type, data=e.data) for e in order.events],
            simulated_generation=service.provider_is_simulated(),
            created_at=order.created_at,
            updated_at=order.updated_at,
        )

    def asset_file(self, db: Session, order_id: str, asset_id: str) -> tuple[Path, str]:
        row = db.get(OrderRecord, order_id)
        if row is None:
            raise OrderError("ORDER_NOT_FOUND", "This order does not exist on the server.", 404)
        order = _to_order(row)
        storage = LocalAssetStorage(Path(get_settings().storage_dir))
        for asset in order.assets:
            if asset.id == asset_id and storage.exists(asset.storage_key):
                return storage.path_for(asset.storage_key), asset.mime_type
        raise OrderError("ASSET_NOT_FOUND", "This file is not stored on the server.", 404)


_service: AdminService | None = None


def get_admin_service() -> AdminService:
    global _service
    if _service is None:
        _service = AdminService()
    return _service
