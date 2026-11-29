"""Controlled admin provisioning: the *only* way a user's `role` becomes
`"operator"`.

There is deliberately no HTTP endpoint for this. `register()`
(`app/services/auth/service.py`) hardcodes every new account to
`"customer"`, and no admin route accepts a `role` field — so a customer
can never grant themselves (or anyone else) admin access through the API.
Promoting someone to operator is an operational action: run this script
directly against the database, by someone who already has shell/DB access
to the deployment.

Safety:
* Dry-run by default; pass --apply to actually write.
* Looks the account up by email (case-insensitive, matching how `users.email`
  is stored) and refuses if it doesn't exist — it never creates accounts.
* Idempotent: promoting an already-operator account is a no-op that still
  reports success.

Usage:
    python -m scripts.promote_admin --email ops@blinkorastudio.com [--apply]
    python -m scripts.promote_admin --email ops@blinkorastudio.com --revoke --apply
"""

from __future__ import annotations

import argparse
import sys

from sqlalchemy import select

from app.db.models import User
from app.db.session import session_scope


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--email", required=True, help="Email of the existing account to promote")
    parser.add_argument("--revoke", action="store_true", help="Demote back to 'customer' instead of promoting")
    parser.add_argument("--apply", action="store_true", help="Actually write; without this, only reports what would happen")
    args = parser.parse_args()

    target_role = "customer" if args.revoke else "operator"
    email = args.email.strip().lower()

    with session_scope() as session:
        user = session.scalar(select(User).where(User.email == email))
        if user is None:
            print(f"No account with email {email!r}.", file=sys.stderr)
            return 1

        if user.role == target_role:
            print(f"{email} is already '{target_role}'. Nothing to do.")
            return 0

        print(f"{'Promoting' if not args.revoke else 'Revoking'}: {email} ({user.id}) {user.role!r} -> {target_role!r}")
        if args.apply:
            user.role = target_role
            session.commit()
            print("Applied.")
        else:
            print("Dry run — nothing was written. Re-run with --apply to commit.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
