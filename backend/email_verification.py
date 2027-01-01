"""First password sign-in for newly provisioned accounts."""
import asyncio
import hashlib
import hmac
import os
import secrets
import time

import requests
from fastapi import HTTPException


def configured():
    return all(os.getenv(k, "").strip() for k in ("RESEND_API_KEY", "VERIFICATION_FROM"))


def deliver(address, code):
    response = requests.post("https://api.resend.com/emails",
        headers={"Authorization": "Bearer " + os.environ["RESEND_API_KEY"]},
        json={"from": os.environ["VERIFICATION_FROM"], "to": [address],
              "subject": "Verify your SIS Companion account",
              "text": f"Your SIS Companion verification code is {code}. It expires in 10 minutes. Do not share it."},
        timeout=10, allow_redirects=False)
    if not 200 <= response.status_code < 300:
        raise requests.RequestException()


async def verify(users, user, code, secret):
    if not user.get("verification_required"):
        return
    now = int(time.time())
    identity = {"id": user["id"], "email": user["email"], "active": True, "verification_required": True}

    def digest(value):
        return hmac.new(secret.encode(), f"verify:{user['id']}:{user['email']}:{value}".encode(), hashlib.sha256).hexdigest()

    if code:
        attempt = await users.find_one_and_update({**identity, "verification.expires": {"$gt": now},
            "verification.remaining": {"$gt": 0}}, {"$inc": {"verification.remaining": -1}})
        if attempt and hmac.compare_digest(attempt["verification"]["digest"], digest(code)):
            saved = await users.update_one({**identity, "verification.digest": digest(code)},
                {"$unset": {"verification": "", "verification_required": ""}, "$set": {"email_verified_at": now}})
            if saved.modified_count:
                user.pop("verification_required", None)
                return
        raise HTTPException(422, "Invalid or expired verification code. Request another code if needed.")
    if not configured():
        raise HTTPException(503, "Verification email is unavailable. Contact your administrator.")
    value = f"{secrets.randbelow(1000000):06d}"
    sent = await users.update_one({**identity, "$or": [{"verification.sent": {"$exists": False}},
        {"verification.sent": {"$lte": now - 60}}]}, {"$set": {"verification": {
            "digest": digest(value), "sent": now, "expires": now + 600, "remaining": 5}}})
    if sent.modified_count:
        try:
            await asyncio.to_thread(deliver, user["email"], value)
        except requests.RequestException:
            await users.update_one({**identity, "verification.digest": digest(value)}, {"$unset": {"verification": ""}})
            raise HTTPException(503, "Verification email could not be sent. Contact your administrator.")
    raise HTTPException(403, {
        "code": "email_verification_required",
        "message": "Check your email for a verification code. You can resend after 60 seconds."
    })
