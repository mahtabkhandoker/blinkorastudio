import os

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.responses import PlainTextResponse

load_dotenv()

app = FastAPI()

VERIFY_TOKEN = os.environ["WHATSAPP_VERIFY_TOKEN"]


@app.get("/")
def root():
    return {"message": "Blinkora WhatsApp API is running"}


@app.get("/webhook")
async def verify_webhook(request: Request):
    mode = request.query_params.get("hub.mode")
    token = request.query_params.get("hub.verify_token")
    challenge = request.query_params.get("hub.challenge")

    if mode == "subscribe" and token == VERIFY_TOKEN:
        print("Webhook verified successfully")
        return PlainTextResponse(challenge)

    return PlainTextResponse("Verification failed", status_code=403)


@app.post("/webhook")
async def receive_webhook(request: Request):
    data = await request.json()

    print("\nIncoming WhatsApp webhook:")
    print(data)

    return {"status": "ok"}
