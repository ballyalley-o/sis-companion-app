"""Single-tenant Microsoft OIDC: PKCE client flow, one-use nonce, explicit account link."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
import secrets
from typing import Literal
from uuid import UUID
import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator
from pymongo.errors import DuplicateKeyError


def guid(value):
    try:
        return str(UUID(value.strip()))
    except (ValueError, TypeError, AttributeError):
        return ""

@dataclass
class MicrosoftConfig:
    tenant_id: str
    client_id: str
    @property
    def enabled(self):
        return bool(guid(self.tenant_id) and guid(self.client_id))
    @classmethod
    def environment(cls):
        return cls(guid(os.environ.get("MICROSOFT_TENANT_ID", "")), guid(os.environ.get("MICROSOFT_CLIENT_ID", "")))

class ChallengeIn(BaseModel):
    platform: Literal["web", "native"]

class LinkChallengeIn(ChallengeIn):
    current_password: str = Field(min_length=1, max_length=72)
    @field_validator("current_password")
    @classmethod
    def password_bytes(cls, value):
        if len(value.encode()) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes")
        return value

class CredentialIn(BaseModel):
    challenge_id: str = Field(min_length=32, max_length=128)
    id_token: str = Field(min_length=1, max_length=30000)

class MicrosoftVerifier:
    def __init__(self, config):
        self.config = config
        self.keys = jwt.PyJWKClient(f"https://login.microsoftonline.com/{config.tenant_id}/discovery/v2.0/keys", timeout=10)
    def verify(self, token, nonce):
        if jwt.get_unverified_header(token).get("alg") != "RS256":
            raise ValueError("Unsupported signing algorithm")
        key = self.keys.get_signing_key_from_jwt(token).key
        claims = jwt.decode(token, key, algorithms=["RS256"], audience=self.config.client_id,
            issuer=f"https://login.microsoftonline.com/{self.config.tenant_id}/v2.0", leeway=30,
            options={"require": ["exp", "iat", "iss", "aud", "nonce", "oid", "tid", "sub"]})
        if claims.get("tid") != self.config.tenant_id or not guid(claims.get("oid")):
            raise ValueError("Wrong Microsoft tenant or object identifier")
        if not isinstance(claims.get("nonce"), str) or not hmac.compare_digest(claims["nonce"], nonce):
            raise ValueError("Sign-in nonce did not match")
        return claims


def register_microsoft_routes(api, db, current_user, public_user, make_token, audit, iso, config=None, verifier=None):
    config = config or MicrosoftConfig.environment()
    verifier = verifier or MicrosoftVerifier(config)
    def configured():
        if not config.enabled:
            raise HTTPException(503, "Microsoft sign-in needs a tenant ID and application client ID")
    @api.get("/auth/microsoft/config")
    async def public_config():
        return {"enabled": config.enabled, "tenant_id": config.tenant_id if config.enabled else None, "client_id": config.client_id if config.enabled else None}

    async def challenge(body, purpose, request, user=None):
        configured()
        now = datetime.now(timezone.utc)
        ip_key = hashlib.sha256((request.client.host if request.client else "unknown").encode()).hexdigest()
        if await db.microsoft_challenges.count_documents({"ip_key": ip_key, "created_at": {"$gt": now - timedelta(minutes=5)}}) >= 40:
            raise HTTPException(429, "Too many sign-in attempts; try again in a few minutes")
        identity, nonce = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        await db.microsoft_challenges.insert_one({"_id": identity, "nonce": nonce, "purpose": purpose, "platform": body.platform, "user_id": user["id"] if user else None, "token_version": user.get("token_version", 0) if user else None, "ip_key": ip_key, "created_at": now, "expires_at": now + timedelta(minutes=5), "used": False})
        return {"id": identity, "nonce": nonce, "client_id": config.client_id, "tenant_id": config.tenant_id}

    @api.post("/auth/microsoft/challenge")
    async def login_challenge(body: ChallengeIn, request: Request):
        return await challenge(body, "login", request)

    @api.post("/account/microsoft/challenge")
    async def link_challenge(body: LinkChallengeIn, request: Request, user=Depends(current_user)):
        configured()
        old_hash = user.get("password_hash")
        if not old_hash or not bcrypt.checkpw(body.current_password.encode(), old_hash.encode()):
            raise HTTPException(400, "Confirm your current SIS password to link Microsoft")
        return await challenge(body, "link", request, user)

    async def consume(body, purpose, user=None):
        configured()
        query = {"_id": body.challenge_id, "purpose": purpose, "used": False, "expires_at": {"$gt": datetime.now(timezone.utc)}}
        if user:
            query.update(user_id=user["id"], token_version=user.get("token_version", 0))
        record = await db.microsoft_challenges.find_one_and_update(query, {"$set": {"used": True}})
        if not record:
            raise HTTPException(401, "Sign-in expired or already used; start Microsoft sign-in again")
        try:
            return await run_in_threadpool(verifier.verify, body.id_token, record["nonce"])
        except (jwt.PyJWTError, ValueError, TypeError):
            raise HTTPException(401, "Microsoft sign-in token is invalid, expired or belongs to another tenant")
        except Exception:
            raise HTTPException(503, "Microsoft sign-in verification is temporarily unavailable; please retry")

    @api.post("/auth/microsoft")
    async def login(body: CredentialIn):
        claims = await consume(body, "login")
        key = f"{claims['tid']}:{guid(claims['oid'])}"
        user = await db.users.find_one({"microsoft_key": key, "active": True}, {"_id": 0})
        if not user:
            raise HTTPException(403, "Sign in with your SIS password first, then connect Microsoft from My account. New users need administrator approval.")
        await audit(user, "auth.login_microsoft", "user", user["id"], {})
        return {"access_token": make_token(user), "user": public_user(user)}

    @api.post("/account/microsoft")
    async def link(body: CredentialIn, user=Depends(current_user)):
        claims = await consume(body, "link", user)
        key = f"{claims['tid']}:{guid(claims['oid'])}"
        if user.get("microsoft_key") and user["microsoft_key"] != key:
            raise HTTPException(409, "A different Microsoft account is already connected")
        try:
            version = user.get("token_version", 0)
            match = {"id": user["id"], "active": True, "microsoft_key": user.get("microsoft_key")}
            if version == 0:
                match["$or"] = [{"token_version": 0}, {"token_version": {"$exists": False}}]
            else:
                match["token_version"] = version
            result = await db.users.update_one(match, {"$set": {"microsoft_key": key, "microsoft_linked_at": iso()}, "$inc": {"token_version": 1}})
        except DuplicateKeyError:
            raise HTTPException(409, "This Microsoft account is already connected to another SIS user")
        if not result.modified_count:
            raise HTTPException(409, "Account changed; sign in again before connecting Microsoft")
        fresh = await db.users.find_one({"id": user["id"]}, {"_id": 0})
        await audit(user, "account.microsoft_link", "user", user["id"], {})
        return {"access_token": make_token(fresh), "user": public_user(fresh)}
