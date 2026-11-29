"""What makes an order worth an operator's attention.

Three independent signals, each already recorded by the order workflow
itself (nothing here is guessed):

* the plan builder's own `operator_flags` (e.g. a Bengali product
  description it couldn't translate, a glare photo kept anyway);
* a product/logo photo accepted with a quality warning;
* a generation that failed.

`flagged` (used for the admin list filter) only looks at the first and
third — the two that mean "this order needs a human decision", not just
"this asset wasn't perfect". `compute_flags` returns the full, readable
list for the order-detail page.
"""

from __future__ import annotations

from app.models.orders import Order


def compute_flags(order: Order) -> list[str]:
    flags: list[str] = []
    if order.status == "FAILED":
        flags.append("Generation failed")
    if order.plan is not None:
        flags.extend(order.plan.operator_flags)
    for asset in order.assets:
        if asset.status == "WARNING" and not asset.superseded:
            flags.append(f"Asset warning ({asset.warning_code or 'quality'}): {asset.filename}")
    return flags


def is_flagged(order: Order) -> bool:
    if order.status == "FAILED":
        return True
    if order.plan is not None and order.plan.operator_flags:
        return True
    return False


# Matches `is_flagged` above, expressed in SQL so the admin order list can
# filter/paginate at the database instead of loading every row into Python.
# Table-qualified because the admin queries join `orders` with `users`,
# which also has a `status` column.
FLAGGED_SQL = (
    "(orders.status = 'FAILED' OR "
    "jsonb_array_length(coalesce(orders.data #> '{plan,operator_flags}', '[]'::jsonb)) > 0)"
)
