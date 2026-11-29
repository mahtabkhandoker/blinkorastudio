# WhatsApp Webhook Service

A minimal FastAPI service that receives and verifies WhatsApp Business (Meta)
webhook events.

## Current implementation

- `GET /` — health check, returns a status message.
- `GET /webhook` — handles Meta's webhook verification handshake. It checks
  `hub.mode` and `hub.verify_token` from the query string against the
  `WHATSAPP_VERIFY_TOKEN` environment variable, and echoes back
  `hub.challenge` on success (HTTP 200) or returns HTTP 403 on failure.
- `POST /webhook` — receives incoming webhook event payloads from Meta (e.g.
  inbound messages, status updates) as JSON and logs them to stdout.

The service does **not** currently send messages, call the Meta Graph API, or
persist any data — it only verifies and logs incoming webhook traffic.

## Technology stack

- Python 3
- [FastAPI](https://fastapi.tiangolo.com/) — web framework
- [Uvicorn](https://www.uvicorn.org/) — ASGI server
- [python-dotenv](https://pypi.org/project/python-dotenv/) — loads `.env` for
  local development

## Local setup

```bash
cd whatsapp
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
```

Edit `.env` and set `WHATSAPP_VERIFY_TOKEN` to a value of your choosing (any
non-guessable string works — it only needs to match what you configure in
the Meta App Dashboard).

## Server startup

```bash
uvicorn app.main:app --reload --port 8000
```

The app will fail to start if `WHATSAPP_VERIFY_TOKEN` is not set, since the
webhook verification endpoint depends on it.

## Webhook configuration

1. Run the server and expose it publicly (e.g. with `ngrok http 8000` during
   development), since Meta requires an HTTPS URL it can reach.
2. In the Meta App Dashboard, under WhatsApp > Configuration, set:
   - **Callback URL**: `https://<your-public-host>/webhook`
   - **Verify token**: the same value as `WHATSAPP_VERIFY_TOKEN` in your `.env`
3. Click **Verify and Save** — Meta sends a `GET /webhook` request which this
   service must answer correctly for the webhook to be accepted.
4. Subscribe to the webhook fields you need (e.g. `messages`) so Meta starts
   sending `POST /webhook` events.

## Implemented functionality

- Webhook verification handshake (`GET /webhook`)
- Incoming webhook event logging (`POST /webhook`)
- Health check endpoint (`GET /`)

## Pending functionality

- Sending messages via the Meta Graph API (no outbound integration yet)
- Parsing/handling specific webhook event types (messages, statuses, etc.)
- Persisting incoming messages or conversation state
- Signature verification of incoming webhook payloads (`X-Hub-Signature-256`)
- Authentication/authorization beyond the webhook verify token
- Automated tests

## Known limitations

- Incoming webhook payloads are only printed to stdout, not stored or acted
  upon.
- There is no validation that incoming `POST /webhook` requests actually
  originate from Meta (no app secret / signature check).
- No retry, idempotency, or error-handling strategy for malformed or
  duplicate webhook deliveries.
- Single-file application with no test suite yet.
