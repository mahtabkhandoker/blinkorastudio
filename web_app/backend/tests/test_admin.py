"""Admin dashboard (P0.6): role enforcement, overview stats, pagination,
search/filter/sort, operator-only detail (internal prompts/flags), asset
access, and audit logging.

Uses `ORDER_STORE=postgres` throughout (like `test_postgres_persistence.py`)
because the admin service reads the `orders`/`users` tables directly for
search, pagination and aggregate stats — the in-memory/file stores the
rest of the suite uses never populate those tables.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.config import get_settings
from app.db.models import AdminAuditLog, OrderRecord, User
from app.db.session import session_scope
from app.main import app
from app.services.orders.service import reset_order_service
from tests.conftest import AuthedTestClient
from tests.test_orders import GOOD, answer, confirm, create, ready_order, upload


def _promote(email: str) -> None:
    """Stands in for `scripts/promote_admin.py --apply`: a direct DB write,
    never an API call."""
    with session_scope() as session:
        user = session.scalar(select(User).where(User.email == email))
        assert user is not None
        user.role = "operator"
        session.commit()


def _force_status(order_id: str, status: str) -> None:
    """Test-only shortcut to produce a GENERATING/FAILED row without
    reimplementing the generation simulation; the real transition is
    already covered by `tests/test_orders.py`."""
    with session_scope() as session:
        row = session.get(OrderRecord, order_id)
        assert row is not None
        row.data = {**row.data, "status": status}
        row.status = status
        session.commit()


def _confirmed_product_order(client: TestClient) -> dict:
    view = ready_order(client, [("Q1", "clothing"), ("Q2", "red cotton saree"), ("GQ1", "heavy")])
    response = confirm(client, view["id"], view["plan"]["revision"])
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def pg_env(monkeypatch):
    monkeypatch.setenv("ORDER_STORE", "postgres")
    get_settings.cache_clear()
    reset_order_service()
    yield
    get_settings.cache_clear()
    reset_order_service()


@pytest.fixture
def seller(pg_env) -> AuthedTestClient:
    c = AuthedTestClient(app)
    c.register_user("Admin Test Seller")
    return c


@pytest.fixture
def operator(pg_env) -> AuthedTestClient:
    c = AuthedTestClient(app)
    user = c.register_user("Ops Person")
    _promote(user["email"])
    return c


def _audit_rows(action: str) -> list[AdminAuditLog]:
    with session_scope() as session:
        return list(session.scalars(select(AdminAuditLog).where(AdminAuditLog.action == action)))


# --- Role enforcement -------------------------------------------------------------------


def test_customer_cannot_reach_any_admin_route(seller):
    order = create(seller)
    assert seller.get("/api/admin/overview").status_code == 403
    assert seller.get("/api/admin/orders").status_code == 403
    response = seller.get(f"/api/admin/orders/{order['id']}")
    assert response.status_code == 403
    assert response.json()["error_code"] == "FORBIDDEN"


def test_unauthenticated_request_gets_401_not_403(pg_env):
    anon = TestClient(app)
    assert anon.get("/api/admin/overview").status_code == 401
    assert anon.get("/api/admin/orders").status_code == 401


def test_registration_can_never_self_promote(pg_env):
    """RegisterRequest has no `role` field at all: a client-supplied one is
    silently dropped, and the service always assigns 'customer'."""
    c = AuthedTestClient(app)
    response = c.post(
        "/api/auth/register",
        json={
            "email": "wannabe-admin@test.local",
            "password": "test-pass-123",
            "display_name": "Wannabe Admin",
            "role": "operator",
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["role"] == "customer"
    assert c.get("/api/admin/overview").status_code == 403


# --- Overview ----------------------------------------------------------------------------


def test_overview_counts_real_rows_by_status(operator, seller):
    draft = create(seller)
    ready = ready_order(seller, [("Q1", "clothing"), ("Q2", "red cotton saree"), ("GQ1", "heavy")])
    generated = _confirmed_product_order(seller)
    assert generated["status"] == "GENERATED"

    failed = _confirmed_product_order(seller)
    _force_status(failed["id"], "FAILED")

    generating = _confirmed_product_order(seller)
    _force_status(generating["id"], "GENERATING")

    confirmed_service = create(seller)
    assert upload(seller, confirmed_service["id"]).status_code == 200
    view = answer(seller, confirmed_service["id"], "Q1", "service")
    view = answer(seller, confirmed_service["id"], "SQ1", "S4")
    view = answer(seller, confirmed_service["id"], "SQ2", "haircuts and beard trims")
    view = answer(seller, confirmed_service["id"], "SQ3", skip=True)
    view = answer(seller, confirmed_service["id"], "SQ4", "Mirpur 10")
    assert view["plan"] is not None
    confirmed = confirm(seller, confirmed_service["id"], view["plan"]["revision"]).json()
    assert confirmed["status"] == "CONFIRMED"

    overview = operator.get("/api/admin/overview")
    assert overview.status_code == 200, overview.text
    body = overview.json()

    # The autouse DB-truncating fixture guarantees an empty `orders` table
    # at the start of this test, so these are exact counts, not bounds.
    assert body["total_orders"] == 6
    assert body["pending_orders"] == 2  # draft + ready
    assert body["confirmed_orders"] == 1
    assert body["generating_orders"] == 1
    assert body["generated_orders"] == 1
    assert body["failed_orders"] == 1
    assert body["simulated_generation"] is True
    assert body["by_status"]["DRAFT"] == 1
    assert body["by_status"]["PLAN_READY"] == 1
    assert sum(body["by_status"].values()) == body["total_orders"]
    assert draft["id"] and ready["id"]  # orders were created, not unused


def test_overview_requires_operator_role(seller):
    assert seller.get("/api/admin/overview").status_code == 403


# --- Flags ---------------------------------------------------------------------------------


def test_bengali_description_flags_the_order(operator, seller):
    ready = ready_order(seller, [("Q1", "clothing"), ("Q2", "লাল সুতির শাড়ি"), ("GQ1", "heavy")])
    detail = operator.get(f"/api/admin/orders/{ready['id']}")
    assert detail.status_code == 200, detail.text
    body = detail.json()
    assert body["flags"], "a non-ASCII product description should raise an operator flag"
    assert any("Bengali" in f or "generic noun" in f for f in body["flags"])

    flagged_list = operator.get("/api/admin/orders", params={"flagged": True, "page_size": 100})
    ids = {item["id"] for item in flagged_list.json()["items"]}
    assert ready["id"] in ids

    unflagged_list = operator.get("/api/admin/orders", params={"flagged": False, "page_size": 100})
    ids = {item["id"] for item in unflagged_list.json()["items"]}
    assert ready["id"] not in ids


def test_failed_generation_is_flagged(operator, seller):
    failed = _confirmed_product_order(seller)
    _force_status(failed["id"], "FAILED")

    flagged_list = operator.get("/api/admin/orders", params={"flagged": True, "page_size": 100})
    ids = {item["id"] for item in flagged_list.json()["items"]}
    assert failed["id"] in ids


# --- Pagination, search, sort ------------------------------------------------------------------


def test_pagination_splits_results_without_overlap(operator, seller):
    created = [create(seller) for _ in range(5)]
    created_ids = {o["id"] for o in created}

    page1 = operator.get("/api/admin/orders", params={"page": 1, "page_size": 2, "search": seller.get("/api/auth/me").json()["email"]})
    page2 = operator.get("/api/admin/orders", params={"page": 2, "page_size": 2, "search": seller.get("/api/auth/me").json()["email"]})
    assert page1.status_code == 200 and page2.status_code == 200
    body1, body2 = page1.json(), page2.json()

    assert body1["pagination"]["page_size"] == 2
    assert len(body1["items"]) == 2
    assert len(body2["items"]) == 2
    ids1 = {i["id"] for i in body1["items"]}
    ids2 = {i["id"] for i in body2["items"]}
    assert ids1.isdisjoint(ids2)
    assert ids1 <= created_ids and ids2 <= created_ids
    assert body1["pagination"]["total"] >= 5
    assert body1["pagination"]["total_pages"] >= 3


def test_search_matches_order_number_and_customer_email(operator, seller):
    me = seller.get("/api/auth/me").json()
    order = create(seller)

    by_number = operator.get("/api/admin/orders", params={"search": order["number"]})
    assert order["id"] in {i["id"] for i in by_number.json()["items"]}

    by_email = operator.get("/api/admin/orders", params={"search": me["email"].upper()})
    assert order["id"] in {i["id"] for i in by_email.json()["items"]}

    by_nothing = operator.get("/api/admin/orders", params={"search": "no-such-order-ever-xyz"})
    assert by_nothing.json()["items"] == []


def test_sort_by_created_at_ascending(operator, seller):
    me = seller.get("/api/auth/me").json()
    first = create(seller)
    second = create(seller)

    response = operator.get(
        "/api/admin/orders",
        params={"search": me["email"], "sort_by": "created_at", "sort_dir": "asc", "page_size": 100},
    )
    ids_in_order = [i["id"] for i in response.json()["items"]]
    assert ids_in_order.index(first["id"]) < ids_in_order.index(second["id"])


def test_status_filter(operator, seller):
    draft = create(seller)
    ready = ready_order(seller, [("Q1", "clothing"), ("Q2", "a plain shirt"), ("GQ1", "heavy")])

    response = operator.get("/api/admin/orders", params={"status": ["DRAFT"], "search": seller.get("/api/auth/me").json()["email"]})
    ids = {i["id"] for i in response.json()["items"]}
    assert draft["id"] in ids
    assert ready["id"] not in ids


# --- Order detail (operator-only internals) ----------------------------------------------------


def test_order_detail_exposes_internal_prompts_and_history(operator, seller):
    generated = _confirmed_product_order(seller)

    response = operator.get(f"/api/admin/orders/{generated['id']}")
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["customer"]["email"] == seller.get("/api/auth/me").json()["email"]
    assert body["simulated_generation"] is True
    assert body["plan"] is not None
    assert len(body["plan"]["shots"]) == 3
    for shot in body["plan"]["shots"]:
        assert shot["prompt"], "operator view must include the assembled English prompt"
        assert isinstance(shot["negative_prompt"], str)
    assert body["order_line"]
    history_types = {e["type"] for e in body["confirmation_history"]}
    assert "plan_confirmed" in history_types
    assert "generation_submitted" in history_types


def test_order_detail_not_found(operator):
    response = operator.get("/api/admin/orders/00000000-0000-0000-0000-000000000000")
    assert response.status_code == 404
    assert response.json()["error_code"] == "ORDER_NOT_FOUND"


def test_admin_asset_route_ignores_ownership_but_requires_operator(operator, seller):
    order = create(seller)
    assert upload(seller, order["id"]).status_code == 200
    mine = seller.get(f"/api/orders/{order['id']}").json()
    asset_id = mine["photos"][0]["id"]

    forbidden = seller.get(f"/api/admin/orders/{order['id']}/assets/{asset_id}/content")
    assert forbidden.status_code == 403

    ok = operator.get(f"/api/admin/orders/{order['id']}/assets/{asset_id}/content")
    assert ok.status_code == 200
    assert ok.content[:4] != b""


# --- Audit logging -----------------------------------------------------------------------------


def test_admin_reads_are_audit_logged(operator, seller):
    order = create(seller)

    before_overview = len(_audit_rows("admin.overview.view"))
    before_list = len(_audit_rows("admin.orders.list"))
    before_view = len(_audit_rows("admin.orders.view"))

    assert operator.get("/api/admin/overview").status_code == 200
    assert operator.get("/api/admin/orders").status_code == 200
    assert operator.get(f"/api/admin/orders/{order['id']}").status_code == 200

    assert len(_audit_rows("admin.overview.view")) == before_overview + 1
    assert len(_audit_rows("admin.orders.list")) == before_list + 1
    assert len(_audit_rows("admin.orders.view")) == before_view + 1

    view_rows = _audit_rows("admin.orders.view")
    assert any(row.resource_id == order["id"] for row in view_rows)

    me = operator.get("/api/auth/me").json()
    assert all(row.actor_user_id == me["id"] for row in view_rows if row.resource_id == order["id"])


def test_denied_admin_attempts_are_not_audit_logged_as_admin_actions(seller):
    """A 403 never gets past `require_operator`, so it must never write an
    `admin.*` audit row — logging a denied customer request as an "admin
    action" would be misleading."""
    before = len(_audit_rows("admin.overview.view"))
    assert seller.get("/api/admin/overview").status_code == 403
    assert len(_audit_rows("admin.overview.view")) == before
