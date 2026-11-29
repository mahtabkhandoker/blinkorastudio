# Blinkora Studio — Backend Developer Handover

**Status reference:** 28 November 2026  
**Repository:** https://github.com/mahtabkhandoker/blinkorastudio  
**Target integration branch:** `web_app` — this is now the single long-lived branch for all web-app development (P0, P0.5, P0.6 and onward). The old per-milestone branches (`feature/p0-order-workflow`, `feature/p0-5-auth-persistence`, `feature/p0-6-admin-dashboard`) are superseded; do not branch new work from them.  
**Product specification:** `web_app/golpo-questions-templates-models.md`  
**Local setup reference:** `web_app/backend/README.md`

## 1. Product and current scope

Blinkora Studio is a marketing-video creation platform for Bangladeshi small businesses. A seller uploads a product photo, answers a short sequence of relevant questions, reviews a creative plan, and confirms an order. The intended production pipeline generates clips from the original photo, edits them into an advertisement, and delivers a final video.

The current MVP is web-only. WhatsApp is deferred. The working name "Golpo" in the specification is not a rebranding instruction. We selected the direct AI-provider integration path (Option A): model testing, real API integration, initial manual editing, and delivery. A separate manual video-generation/fulfillment system is not required.

## 2. Technology stack

| Layer | Current implementation |
|---|---|
| Backend | Python, FastAPI, Uvicorn |
| Validation and configuration | Pydantic, pydantic-settings |
| Database | PostgreSQL 16 in local Docker Compose, SQLAlchemy 2.x, psycopg, Alembic |
| Authentication | Argon2id passwords, opaque server-side sessions, HTTP-only cookies, double-submit CSRF |
| Image intake | Pillow, server-side validation, private local filesystem |
| Frontend | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS, next-intl |
| Testing | pytest, FastAPI TestClient, Node unit tests, TypeScript, ESLint |
| Development | Git/GitHub, Docker Compose; WSL/Linux commands below |
| Planned, not implemented | Real video provider, durable background jobs (Redis/Celery proposed), object storage, editing pipeline, SSLCOMMERZ payments |

## 3. Completed milestones and verification status

| Milestone | Implemented | Verification |
|---|---|---|
| P0 | Server-owned order workflow, photo intake, product/service routing, questions, template-driven creative plan, confirmation, brand inputs, simulated generation and feedback | Covered by the same 132-test backend suite below (P0 tests were not re-isolated) |
| P0.5 | Real authentication, PostgreSQL persistence, order ownership, My Orders and resume, confirmation locking and idempotency | Covered by the same 132-test backend suite below |
| P0.6 | Read-only role-protected admin overview/list/detail, internal prompts, flags, asset access and audit logging | See below — re-run and confirmed on 28 Nov 2026 |

**Actually re-run on 28 November 2026, on this `web_app` working tree, with the admin fix below applied:**

| Check | Result |
|---|---|
| Backend `pytest` (`web_app/backend`, against a fresh `blinkora_test` DB) | **132 passed**, 0 failed |
| Frontend unit tests (`npm run test:unit`) | **7 passed**, 0 failed |
| `npx tsc --noEmit` | Clean, no errors |
| `npm run lint` (ESLint) | Clean, no errors or warnings |
| `npm run build` (Next.js production build) | **Succeeded** — all routes (including `/admin`, `/admin/orders`, `/admin/orders/[orderId]`) compiled and prerendered for both `en` and `bn` locales |
| Live backend smoke test: register → promote via `scripts/promote_admin.py --apply` → re-check session | **Confirmed**: `/api/auth/me` reflects `role: operator` and `/api/admin/overview` returns `200` on the very next request, with no logout/login needed — the backend always re-reads `role` from the `users` table per request (see `app/services/auth/service.py::resolve_session`) |

Not independently re-run for this handover: a live browser click-through of the full seller + two-operator acceptance script in §9. TypeScript/ESLint/build passing is not a substitute for that — budget time for it as the first task (§10).

There is no separate remote commit to reconcile: this handover is being prepared directly on the `web_app` branch's current working tree, which already contains P0, P0.5 and the uncommitted P0.6 work. Record the actual handover commit with `git rev-parse HEAD` once the maintainer's chosen files are committed (see the staging recommendation this handover report gives separately); do not assume `main` contains these milestones — `main` is still pre-P0.

**Admin access bug — investigated and fixed.** The maintainer reported `Admin access required` persisting even after promoting an account. Root cause, confirmed by reading the code and by live-reproducing the backend half of the flow (see table above):

- The backend was never the problem: `AuthService.resolve_session` re-reads `role` from the `users` table on every request, so a promotion takes effect on the user's very next API call, with no server-side caching and no need to log out.
- The actual defect was in the frontend: `AuthProvider` (`web_app/lib/auth/auth-context.tsx`) only called `GET /api/auth/me` once, on mount. If an already-signed-in seller was promoted mid-session and then navigated client-side to `/admin` (a Next.js App Router client-side transition, which does not remount the provider), the React `user` state still held the pre-promotion `role: "customer"`, and the admin layout's client-side gate denied access — even though the backend would have allowed the exact same session. Logging out and back in "fixed" it only because `login()` sets fresh user state from the login response.
- **Fix applied in this handover:** `AuthProvider` now exposes a `refresh()` method that re-calls `/api/auth/me`, and `app/[locale]/admin/layout.tsx` calls it on every entry into the admin section before deciding whether to show the forbidden screen. A promoted operator now sees the dashboard immediately on navigating to `/admin`, without a logout/login round-trip. This is a minimal, scoped fix — no other route guards or auth-context consumers were changed.
- Server-side enforcement (`require_operator` on every `/api/admin/*` route) was never affected by this bug and was not weakened by the fix; the fix only corrects the client-side UX gate catching up to the already-correct backend state.
- Not yet verified: an actual browser click-through of "promote in one terminal while a logged-in tab is open, then click into `/admin` without reloading." The fix is covered by the type-check/lint/build passes above, but a manual browser pass is still recommended as a first-day sanity check (§10).

**Important:** The mock provider produces no real video. A simulated `GENERATED` status is not a delivered advertisement. Do not treat the current application as production-ready.

## 4. Architecture and code map

```text
Customer web app / Admin dashboard (Next.js)
                    |
       REST API + session cookie + CSRF
                    |
                 FastAPI
                    |
    Auth / Order service / Admin read APIs
          |                   |
   Question and plan engine   Generation provider interface
          |                   (MockVideoProvider only)
          |
   PostgreSQL + private local asset storage
```

All paths below are relative to `web_app/backend/` unless stated otherwise.

| Path | Responsibility |
|---|---|
| `app/main.py` | Application entry point, router registration, CORS |
| `app/core/config.py` | Environment-based configuration |
| `app/api/deps.py` | Session authentication, CSRF, operator authorization (P0.6) |
| `app/api/routes/auth.py` | Registration, login, logout, current user |
| `app/api/routes/orders.py` | Customer order API and legacy internal operator route |
| `app/api/routes/admin.py` | P0.6 read-only admin API |
| `app/models/orders.py` | Typed order aggregate, answers, plan, shots, generation, customer-safe views |
| `app/services/orders/catalog.py` | Localized question catalog and routing tables |
| `app/services/orders/questions.py` | Deterministic next-step logic, defaults, validation, conditional questions |
| `app/services/orders/templates.py` | Prompt templates, slot defaults, negative constraints and assembler |
| `app/services/orders/plan_builder.py` | Structured creative plans, generation request construction |
| `app/services/orders/service.py` | Order lifecycle, ownership, confirmation, generation orchestration |
| `app/services/generations/providers.py` | `VideoGenerationProvider` protocol, request/status types and mock implementation |
| `app/services/assets/intake.py` | Upload validation and local storage |
| `app/services/auth/` | Password hashing, sessions, CSRF, rate limiting |
| `app/services/admin/flags.py` | P0.6 operator flag interpretation |
| `app/db/models.py`, `app/db/session.py` | Database schema and connection/session handling |
| `app/repositories/postgres_orders.py` | Persistent order repository and confirmation row lock |
| `alembic/` | Database migrations |
| `scripts/promote_admin.py` | P0.6 controlled operator provisioning |
| `scripts/migrate_json_orders.py` | Optional legacy JSON migration; dry-run first |
| `tests/` | Order, authentication, ownership, persistence and admin regression tests |

Frontend entry points (relative to `web_app/`): `components/order/OrderFlow.tsx`, `lib/order/use-order-controller.ts`, `lib/api/orders.ts`, `lib/api/auth.ts`, `lib/auth/auth-context.tsx`, and P0.6 `lib/api/admin.ts`, `lib/admin/use-admin-api.ts`, `app/[locale]/admin/`.

## 5. Conversational workflow and prompt construction

The active P0 chatbot is a deterministic, task-oriented conversational workflow, not a free-form LLM agent. There is no trained product classifier, RAG, embedding search or vision model in the active flow. In implementation terms it is five mechanisms working together, all in `app/services/orders/`:

- **State machine.** Each order has a `status` (`DRAFT → PLAN_READY → CONFIRMED → GENERATING → GENERATED | FAILED`, `app/db/models.py::OrderRecord.status`). Every mutation checks the current status before acting (`PRE_CONFIRM_STATUSES` in `questions.py`; the row lock in confirmation) — there is no implicit "current step" tracked separately from this status plus the answers already on file.
- **Conditional routing.** `questions.py::Route` resolves product/service "kind" and the product taxonomy (G1 Soft … G5 Fresh/Dry) or service scenario (S1–S4) from the answers collected so far, and that route — not a fixed script — determines which question group applies next.
- **Slot filling.** Each question (`F1, Q1, Q1a, Q2, GQ*, SQ*, C, P, R` in `catalog.py`) fills one named slot in the eventual creative plan (`templates.py`'s "slot defaults"); every slot has a default, so an order can reach a plan even if the seller skips a question — nothing is ever left for free-text inference.
- **Template-based prompt engineering.** `templates.py` holds per-shot prompt templates with slots and negative-constraint lists; `plan_builder.py` picks the template set for the resolved route and the assembler renders the final English provider prompt from filled slots only at confirmation time. Shop name, phone number, price and Bengali overlay text are deliberately excluded from the generation prompt — those belong to post-production/overlay, not the model call.
- **Legacy LLM integration (present, not active).** `app/services/chatbot/` (`orchestrator.py`, `llm_client.py`, `prompt_builder.py`, `system_prompt.py`, `missing_fields.py`, `brief_builder.py`) is an older free-text, OpenAI-compatible chat engine with its own regex/keyword field extraction. It predates the deterministic `/api/orders` workflow, is not imported by it, and is reachable only via the separate legacy `/api/chat/*` routes still mounted in `main.py`. Treat it as dead weight to be audited for removal, not a fallback to wire back in.

- The backend chooses one next step based on the stored order state, answers and usable assets. The frontend renders the returned `OrderView` and submits inputs.
- Product routing uses a predefined taxonomy: G1 Soft, G2 Rigid, G3 Reflective, G4 Flowing, G5 Fresh/Dry. Service orders use S1–S4 scenarios. Classification is based on user choices, not image recognition.
- Questions use identifiers such as F1, Q1, Q1a, Q2, GQ, SQ, C, P and R. Conditional rules and defaults avoid asking irrelevant questions.
- A typical product plan contains main, close-up and wide shots; service scenarios may have different shot counts or no generative shot (e.g. poster). Do not hard-code exactly three paid calls for every order.
- The plan stores template IDs, slots, motion, aspect ratio, source asset, negative constraints and plan revision. The assembler constructs provider prompts at submission time. Shop name, phone, prices and Bengali overlays belong in post-production, not the video prompt.
- Bengali product descriptions currently use generic English fallbacks and operator flags; arbitrary Banglish text is not reliably translated. C2 shot-change notes are for operator review, not automatic prompt edits.
- The older `app/services/chatbot/` contains regex/keyword extraction and an optional OpenAI-compatible client. It is not used by the active `/api/orders` workflow. Do not accidentally reconnect the legacy frontend engine as a production fallback.

Typical flow: format/photo -> category -> conditional subtype -> description -> relevant group/scenario questions -> plan -> confirmation -> brand inputs while generation runs -> feedback. Current mock feedback must be separated from real post-delivery feedback when actual delivery is implemented.

## 6. Database and security contracts

Current database model: `users`, `auth_sessions`, `identity_links` (reserved for future verified identity linking), `order_sequence`, `orders`, plus `admin_audit_log` in P0.6. Orders have indexed ownership, number, channel and status columns; answers, creative plans, asset metadata, generation and event/feedback data are stored as a typed JSONB aggregate. Keep the existing Pydantic model and migrations aligned; normalize only where there is a concrete need.

- Passwords are Argon2id hashed. Session cookies carry random opaque tokens; only SHA-256 token hashes are persisted. Sessions expire and can be revoked.
- Authenticated mutations require the CSRF cookie value in `X-CSRF-Token`. Browser requests must include credentials. Use the same `localhost` hostname for frontend and backend during local development.
- Every customer order/asset request must derive ownership from the authenticated user. Cross-owner access returns 404; never trust an owner ID or role provided by the client.
- P0.6 admin APIs require `operator` on the server. Promotion is an operational CLI action, not a public API. The admin interface is read-only. Never expose internal prompts to customer views.
- Confirmation uses a plan revision, `Idempotency-Key` and PostgreSQL row lock. Retain these guarantees when adding durable jobs or external paid calls. Do not assume database rollback reverses a provider charge.
- Use private asset access and never expose filesystem paths, tokens, personal data or provider keys in logs or Git.

## 7. Local development setup

Prerequisites: Git, Python 3 (a supported version compatible with the repository dependencies), Docker Engine/Desktop with Compose v2, and a Node.js version compatible with the pinned Next.js package. Use the backend README for environment-specific adjustments. Commands below are for Linux/WSL/macOS shells.

### 7.1 Clone and select the `web_app` branch

```bash
git clone https://github.com/mahtabkhandoker/blinkorastudio.git
cd blinkorastudio
git fetch origin
git branch -a
git switch --track origin/web_app
git log -1 --oneline
git status --short
```

If the branch already exists locally, use `git switch web_app` instead. `web_app` is now the single long-lived integration branch for all web-app milestones (P0 onward) — do not start new feature work from `main`, which predates P0, and do not resurrect the old `feature/p0-*` branches. Open new work on a short-lived branch cut from `web_app`, and merge back into `web_app` via PR.

### 7.2 Backend and database (terminal 1)

```bash
cd web_app/backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt -r requirements-dev.txt
cp -n .env.example .env
# Confirm local-only settings in .env before starting.
docker compose up -d
docker compose ps
# Wait until PostgreSQL is healthy before migrating.
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

PostgreSQL Compose maps host port `55432` to container port `5432`. The dev database is `blinkora`. The template contains disposable local settings. Use the template instead of sharing the previous developer's real `.env` or database. Keep `ORDER_STORE=postgres` and `VIDEO_GENERATION_PROVIDER=mock`. Use `COOKIE_SECURE=false` only on local HTTP; require HTTPS and secure cookies outside local development.

Verify `http://localhost:8000/health`, Swagger at `http://localhost:8000/docs`, or ReDoc at `http://localhost:8000/redoc`.

### 7.3 Frontend (terminal 2, from repository root)

```bash
cd web_app
npm ci
cp -n .env.example .env.local
# Ensure NEXT_PUBLIC_CHAT_API_URL=http://localhost:8000
npm run dev
```

If the checked-out branch has no npm lockfile, use `npm install` instead and coordinate lockfile changes. Use `http://localhost:3000/en/register`, `/en/login`, `/en/dashboard` and `/en/admin`. Bengali routes use `/bn/`. With no backend URL the older frontend may expose a labeled local demo; do not mistake it for the persisted order workflow.

### 7.4 Local operator account

Register a new local account through the web app. From `web_app/backend/` (with the same database configuration as the running API):

```bash
.venv/bin/python -m scripts.promote_admin --email developer@example.com
# After verifying the target account in the dry run:
.venv/bin/python -m scripts.promote_admin --email developer@example.com --apply
```

Replace the example address with the registered local account. After `--apply`, you no longer need to log out — `AdminLayout` re-checks `/api/auth/me` every time you navigate into `/admin` (see the admin-access fix in §3), so simply opening or re-opening `/en/admin` picks up the new role. If the UI still denies access: confirm you passed `--apply` (not just the dry run) and that the script reported `'customer' -> 'operator'` / `Applied.`; confirm the script and the running backend point at the same `DATABASE_URL` (run both from `web_app/backend/` with the same `.env`, or export `DATABASE_URL` identically in both terminals); check `GET /api/auth/me` in the browser's network panel directly — its response should show `role: "operator"`. Do not bypass the role check. Use individual test accounts rather than shared credentials.

## 8. API orientation

Use Swagger and source schemas as the authoritative API contract. Route families below describe the implementation through reported P0.6.

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | Establish authenticated session |
| POST | `/api/auth/logout` | Revoke session |
| GET | `/api/auth/me` | Current user and P0.6 role |
| GET | `/api/orders/options` | Format and upload options |
| GET / POST | `/api/orders` | List owned orders / create order |
| GET | `/api/orders/{id}` | Resume order and get next step |
| PUT | `/api/orders/{id}/format` | Select format |
| POST | `/api/orders/{id}/assets` | Upload private asset (multipart) |
| GET | `/api/orders/{id}/assets/{aid}/content` | Retrieve owned asset |
| POST | `/api/orders/{id}/answers` | Submit answer, skip/default or feedback where applicable |
| POST | `/api/orders/{id}/plan/change` | Request plan change |
| POST | `/api/orders/{id}/plan/confirm` | Confirm revision with idempotency key |
| GET | `/api/admin/overview` | Operator counts |
| GET | `/api/admin/orders` | Operator search/filter/sort/pagination |
| GET | `/api/admin/orders/{id}` | Operator detail and internal prompts |
| GET | `/api/admin/orders/{id}/assets/{aid}/content` | Operator asset access |

The legacy `/api/internal/orders/{id}` is a separate token-gated endpoint. Leave its token unset unless deliberately needed; review its disposition before deployment. The older chat, asset validation, creative-plan and generation routes also remain mounted in the prior codebase; audit their exposure rather than assuming all endpoints are authenticated.

## 9. Testing and development workflow

Create a separate local test database once (if not already created). Never run tests against dev, staging or production data: fixtures truncate tables. In particular, explicitly override any exported `DATABASE_URL` before invoking pytest.

```bash
# From web_app/backend, with local Compose PostgreSQL running:
docker exec blinkora_studio_postgres psql -U blinkora -d blinkora -c 'CREATE DATABASE blinkora_test OWNER blinkora;'
# If it already exists, skip creation. Match the disposable local Compose settings.
DATABASE_URL=postgresql+psycopg://blinkora:blinkora_dev@localhost:55432/blinkora_test \
  .venv/bin/python -m pytest -q
```

From `web_app/`:

```bash
npm run test:unit
npx tsc --noEmit
npm run lint
npm run build
```

Browser acceptance: create seller A and B; upload and confirm an order as A; sign out/in and resume; verify B cannot access A's order or asset; verify a normal customer cannot open admin APIs; promote a separate local operator and verify overview, filters, internal prompts, assets and audit events. Confirm simulated generation never masquerades as real delivery. Verify persistence after backend restart. Report actual results and failures rather than reusing historical counts.

Branch new work from `web_app`, not `main`. Read project instructions (`AGENTS.md`, `CLAUDE.md`) and the product spec; run baseline tests; make small reviewable commits and open a PR back into `web_app`. Do not force-push or merge without review. Do not touch the separate untracked `whatsapp/` work — it is a distinct, out-of-MVP effort. Do not commit `.env`, storage contents, private customer data or credentials. Paid calls require explicit budget approval.

## 10. Pending work and recommended order

| Priority | Task | Acceptance criteria |
|---|---|---|
| First | Onboarding and P0.6 verification | Local setup, migrations, tests, browser admin access resolved, known gaps recorded |
| Next | Controlled video model benchmark | Compare product fidelity, labels, motion, artifacts, usability, latency and measured cost; select provider with team approval |
| Next | Real provider adapter | Implement `VideoGenerationProvider` and existing `ShotGenerationRequest`/`ProviderJobStatus` contracts; isolate API credentials; test with fake responses; explicit paid-call gate |
| High | Durable generation orchestration | Persist job/attempt state, safe enqueue and recovery, per-shot idempotency, bounded retries/timeouts, cost limits and status reporting; evaluate Redis/Celery |
| High | Private object storage | Storage abstraction for input images and outputs, authorized access, temporary provider-readable URLs or uploads as required, deletion/retention policy |
| High | Editing and delivery | Initially manual editing per product spec; connect actual output delivery and separate generated/edited/delivered states. Later automate stitching and overlays; test Bengali text shaping |
| High | Payments and packages | SSLCOMMERZ verified server-side payments, idempotent callbacks, persistent payment/credit ledger, refund/failure policy; no paid generation without entitlement |
| Before launch | Security and operations | Fix concurrency gaps, distributed rate limiting, legacy route exposure, cookie/CSRF deployment config, backups, logs, metrics, privacy and account recovery |
| Final | Deployment and pilot | HTTPS/domain, production infrastructure, staging, end-to-end seller testing, pricing validation and launch approval |

### Immediate engineering assignment: model benchmark

Read Section 3.4 of `web_app/golpo-questions-templates-models.md`. Test representative photos across G1–G5 and the service case with consistent templates/settings. The spec lists seven candidate models and an illustrative budget; confirm the actual number of test photos, supported resolutions/aspect ratios, negative-prompt compatibility, current prices, commercial terms, batch latency and budget before spending anything. Record per-shot results including provider/model version, input fixture ID, template ID, prompt, duration, resolution, generation latency, attempts, cost and human quality rating. Use consented or licensed non-sensitive images. Runway may be evaluated separately if the team approves.

The next developer should not commit to a provider based solely on a leaderboard or historical estimates. A provider adapter should use `submit(request)` and `get_status(provider_job_id)` or evolve the contract explicitly if required. The current mock never returns a video URL. Real paid jobs need recovery and deduplication semantics beyond the current confirmation lock, especially if a network timeout occurs after provider acceptance.

## 11. Known limitations / non-goals

- Rate limiting is currently in-memory and IP-based; most mutating order paths have only a process-local lock. Plan confirmation has a DB row lock, but other concurrent writes need review before multi-worker deployment.
- Local asset storage cannot be shared across backend instances without a shared storage solution.
- Legacy unauthenticated routes need a production exposure review. Operator MFA/scoping, password reset and email verification are not implemented.
- P0.6 admin list/overview depend on PostgreSQL; audit retention/export and larger-scale flag/query optimization are deferred.
- Automatic photo understanding, robust Banglish extraction/translation, voice notes and automatic video quality assessment are deferred; S2 before/after intake and certain spec-driven photo rules are incomplete. Do not introduce these as mandatory MVP tasks without agreement.
- WhatsApp is outside MVP; preserve compatibility without implementing its integration now.
- Real video generation, actual final video delivery, payments and production deployment are not implemented as of this handover reference.

## 12. Handover acceptance

The incoming developer should be able to clone `web_app`, start a fresh local database, migrate, run tests, create and resume a seller order, explain the deterministic question/plan engine, view the read-only admin dashboard with a properly provisioned local operator, and identify the provider integration boundary. The maintainer should provide the final handover commit (`git rev-parse HEAD` on `web_app` after the staged files are committed), repository permissions and approved next task. Provider credentials and any customer data must be transferred only through an approved secure channel, never through this document or the public repository.

## 13. Repository exposure check (public repo)

The GitHub repository is public. As of this handover:

- No `.env` file, API key, password, private key or database file is tracked in Git anywhere under `web_app/` (`git ls-files` audited for `.env*`, `storage/`, `uploads/`, `.venv/`, key/credential patterns — all clean; only `.env.example` templates are tracked, and they contain no real values).
- The one locally-uploaded customer asset present on this machine (`web_app/backend/storage/uploads/...`) is under a path excluded by both the root and backend `.gitignore` (`storage/`) and is not tracked.
- `web_app/node_modules/`, `.next/`, `.venv/`, and Python `__pycache__`/`.pytest_cache` are all gitignored and untracked.
- The new P0.6 admin files (routes, models, services, migration, script, frontend components) were read end-to-end for this handover and contain no hardcoded credentials, tokens or real email addresses — only placeholder examples (`ops@blinkorastudio.com`, `developer@example.com`).
- `whatsapp/` is untracked and was intentionally left untouched for this handover (out of MVP scope); it was not inspected for secrets and should be reviewed separately before any commit touches it.
- Before pushing, re-run `git status` and `git diff --cached` on whatever is actually staged — this check covered the tree as of 28 November 2026, not any files added afterward.
