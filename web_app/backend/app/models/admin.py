"""Operator-facing view models for the admin dashboard (P0.6).

These are deliberately separate from `app/models/orders.py`'s customer-safe
`OrderView` family: an `AdminOrderDetailView` is allowed to carry the
English generation prompt, the negative-prompt terms and flags that must
never reach a customer-facing client.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.models.orders import (
    AnsweredView,
    AssetView,
    Channel,
    FormatChoice,
    GenerationStatus,
    OrderStatus,
)

OrderSortField = Literal["created_at", "updated_at", "status", "number"]
SortDirection = Literal["asc", "desc"]


class AdminCustomerView(BaseModel):
    id: str
    email: str
    display_name: str
    created_at: datetime


class AdminOverviewView(BaseModel):
    """Real counts from the `orders` table, grouped the way the dashboard's
    headline tiles need them. `pending` is anything the seller hasn't
    confirmed yet (`DRAFT` + `PLAN_READY`); the generation-related statuses
    are broken out individually because "generating" vs "generated" vs
    "failed" need separate tiles."""

    total_orders: int
    pending_orders: int
    confirmed_orders: int
    generating_orders: int
    generated_orders: int
    failed_orders: int
    flagged_orders: int
    by_status: dict[str, int]
    simulated_generation: bool


class AdminOrderSummaryView(BaseModel):
    id: str
    number: str
    title: str
    status: OrderStatus
    channel: Channel
    format: FormatChoice
    customer: AdminCustomerView
    flagged: bool
    flag_count: int
    created_at: datetime
    updated_at: datetime


class AdminPagination(BaseModel):
    page: int
    page_size: int
    total: int
    total_pages: int


class AdminOrderListView(BaseModel):
    items: list[AdminOrderSummaryView]
    pagination: AdminPagination


class AdminShotPromptView(BaseModel):
    index: int
    role: str
    template_id: str
    prompt: str
    negative_prompt: str
    change_note: str | None = None
    generates_video: bool


class AdminPlanView(BaseModel):
    revision: int
    kind: Literal["product", "service"]
    group: str | None = None
    scenario: str | None = None
    variant: str | None = None
    category: str
    product_description: str
    group_answers: dict[str, str]
    format: FormatChoice
    aspect_ratio: str
    deliverables: list[str]
    operator_flags: list[str]
    shots: list[AdminShotPromptView]


class AdminGenerationShotView(BaseModel):
    shot_index: int
    template_id: str
    status: GenerationStatus
    tries: int
    error: str | None = None


class AdminGenerationView(BaseModel):
    id: str
    status: GenerationStatus
    provider: str
    simulated: bool
    plan_revision: int
    shots: list[AdminGenerationShotView]
    submitted_at: datetime
    completed_at: datetime | None = None


class AdminEventView(BaseModel):
    at: datetime
    type: str
    data: dict


class AdminOrderDetailView(BaseModel):
    id: str
    number: str
    title: str
    channel: Channel
    locale: str
    status: OrderStatus
    format: FormatChoice
    customer: AdminCustomerView
    photos: list[AssetView]
    logo: AssetView | None = None
    answered: list[AnsweredView]
    plan: AdminPlanView | None = None
    generation: AdminGenerationView | None = None
    flags: list[str]
    order_line: str
    confirmation_history: list[AdminEventView]
    simulated_generation: bool
    created_at: datetime
    updated_at: datetime
