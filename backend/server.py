import label_link
from inventory_enquiry import inventory_enquiry
from warehouse import WarehouseId, WAREHOUSE_IDS, initialize_warehouses
from pick_list import register_pick_list
from count_extra import register_count_extra
from common_item import register_common_items, preferred_products
from domain.product.location import visible_stock
from domain.product.route import register_product_routes
from feature_setting import register_feature_setting, feature_response, read_features
from email_verification import verify
import hashlib
import logging
from account_policy import REGIONAL_ROLES, STATE_ROLES, FIELD_ROLES, RIG_ROLES, Role, account_assignment, role_allowed, session_current
from account_assignment import assignment_values
from domain.request.access import request_filter, ensure_request_access
from domain.request.edit import edit_request, revision_filter
from domain.request.adjustment import adjust_request, plan_adjustment, permitted as permit_adjustment
from domain.request.recipient import request_options, resolve_recipient, recipient_label
from order_api import register_order_routes
from domain.warehouse.route import register_warehouse_layout
from domain.warehouse.repair import register_position_repair
from domain.warehouse.repository import read_layout
from domain.warehouse.identity import canonical_location, layout_codes
from microsoft_auth import register_microsoft_routes
from account_api import register_account_routes
from domain.directory.service import register_directory
from domain.allocation.service import register_allocation
from domain.storage.route import register_storage
from domain.rig.route import register_rig_content
from domain.preset.route import register_preset
from catalogue_admin import enforce_policy, register_catalogue_admin
from catalogue_delete import register_delete_routes
from equipment_compliance import COMPLIANCE_FIELD, compliance_indicator, legion_code, name_code
from equipment_registry import RegistryField, register_equipment_registry
from equipment_setup import validate_kit_links, configured_contents, equipment_profile, resolve_serial, kit_shortage
from equipment_checklist import KitCheck, check_contents, return_contents
from equipment_record import register_equipment_record
from equipment_csv import register_equipment_csv
from equipment_link_csv import register_equipment_link_csv
from equipment_handover import EquipmentHandover, next_record_number
from bin_content import bin_content_counts, stored_equipment_query
from internal_inventory import register_inventory_routes
from inventory_mode import INTERNAL, PROVIDER
from stock_condition import UsedCount, condition_fields, mark_used
from inventory_workbook import equipment_status
from equipment_circulation import overdue as equipment_overdue
from purchase_shortage import purchase_shortage
import os
import uuid
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from pathlib import Path
from typing import Annotated, List, Literal, Optional
from urllib.parse import parse_qs, unquote, urlparse

import base64
import io
import re
from difflib import SequenceMatcher, get_close_matches

import bcrypt
import jwt
import qrcode
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import HTMLResponse, Response
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, ConfigDict, Field, field_validator
from pymongo.errors import DuplicateKeyError
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import seed as seed_mod  # noqa: E402
import storage  # noqa: E402
import zoho_api as zoho  # noqa: E402

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]
JWT_SECRET = os.environ["JWT_SECRET"]
APP_NAME = os.environ["APP_NAME"]
PUBLIC_APP_URL = os.environ.get("PUBLIC_APP_URL", "").rstrip("/")
APP_ENV = os.environ.get("APP_ENV", "production").lower()
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
CORS_ORIGINS = [origin.strip() for origin in os.environ.get("CORS_ORIGINS", "").split(",") if origin.strip()]
if not CORS_ORIGINS:
    if APP_ENV == "development":
        CORS_ORIGINS = ["http://localhost:8081", "http://127.0.0.1:8081"]
    else:
        raise RuntimeError("Set CORS_ORIGINS to the exact deployed frontend origins")
if APP_ENV == "production" and "*" in CORS_ORIGINS:
    raise RuntimeError("Wildcard CORS origins are not allowed in production")
if len(JWT_SECRET) < 32:
    raise RuntimeError("JWT_SECRET must contain at least 32 characters")

app = FastAPI(title="SIS Companion API")
api = APIRouter(prefix="/api")
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("siscompanion")

NOPROJ = {"_id": 0}


def nid():
    return uuid.uuid4().hex


def now():
    return datetime.now(timezone.utc)


def iso():
    return now().isoformat()


# ---------------------------------------------------------------- auth
def make_token(user):
    if user.get("verification_required"):
        raise HTTPException(403, "Verify your email using password sign-in first")
    payload = {"sub": user["id"], "role": user["role"], "version": user.get("token_version", 0), "iat": now(), "exp": now() + timedelta(days=7)}
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def public_user(u):
    return {**{k: u.get(k) for k in ("id", "email", "name", "role", "warehouse_id", "active", "rig_id", "photo_path", "created_at")}, **account_assignment(u), "microsoft_linked": bool(u.get("microsoft_key"))}


async def current_user(request: Request):
    auth = request.headers.get("Authorization", "")
    token = auth[7:] if auth.startswith("Bearer ") else request.query_params.get("token")
    if not token:
        raise HTTPException(401, "Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid or expired token")
    user = await db.users.find_one({"id": payload.get("sub"), "active": True}, NOPROJ)
    if not user or user.get("verification_required") or not session_current(payload, user):
        raise HTTPException(401, "Invalid or expired token")
    enforce_policy(request, user)
    return user


def roles(*allowed):
    async def dep(user=Depends(current_user)):
        if not role_allowed(user["role"], allowed):
            raise HTTPException(403, "Insufficient permissions")
        return user
    return dep


def scope_wh(user, warehouse_id: Optional[str]):
    """Managers are locked to their warehouse; others may filter or see all."""
    if user["role"] in STATE_ROLES:
        if user.get("warehouse_id") not in WAREHOUSE_IDS:
            raise HTTPException(403, "Your regional warehouse assignment is missing")
        if warehouse_id and warehouse_id != user["warehouse_id"]:
            raise HTTPException(403, "Managers can only access their own warehouse")
        return user["warehouse_id"]
    return warehouse_id


def ensure_wh_access(user, warehouse_id):
    if user["role"] in STATE_ROLES and (not user.get("warehouse_id") or warehouse_id != user["warehouse_id"]):
        raise HTTPException(403, "Managers can only access their own warehouse")


class LoginIn(BaseModel):
    verification_code: str | None = Field(default=None, pattern=r"^[0-9]{6}$")
    email: str
    password: str


@api.post("/auth/login")
async def login(body: LoginIn):
    user = await db.users.find_one({"email": body.email.strip().lower()}, NOPROJ)
    ok = user and user.get("password_hash") and bcrypt.checkpw(body.password.encode(), user["password_hash"].encode())
    if not ok or not user.get("active"):
        raise HTTPException(401, "Incorrect email or password")
    await verify(db.users, user, body.verification_code, JWT_SECRET)
    await audit(user, "auth.login", "user", user["id"], {})
    return {"access_token": make_token(user), "user": public_user(user)}


@api.get("/auth/me")
async def me(user=Depends(current_user)):
    return public_user(user)


class GoogleCredentialIn(BaseModel):
    credential: str


@api.post("/auth/google")
async def google_login(body: GoogleCredentialIn):
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(503, "Google sign-in is not configured")
    try:
        data = await run_in_threadpool(id_token.verify_oauth2_token, body.credential, GoogleRequest(), GOOGLE_CLIENT_ID)
    except ValueError:
        raise HTTPException(401, "Google sign-in token is invalid or expired")
    email = (data.get("email") or "").strip().lower()
    if not email or data.get("email_verified") is not True:
        raise HTTPException(401, "Google account must have a verified email")
    user = await db.users.find_one({"email": email}, NOPROJ)
    if not user:
        raise HTTPException(403, "Request access and wait for SIS administrator approval.")
    if not user.get("active"):
        raise HTTPException(403, "Your account is deactivated. Contact an admin.")
    await audit(user, "auth.login_google", "user", user["id"], {})
    token = make_token(user)
    return {"session_token": token, "access_token": token, "user": public_user(user)}


class LegacySessionIn(BaseModel):
    session_id: str


@api.post("/auth/session")
async def retired_emergent_session(body: LegacySessionIn):
    raise HTTPException(401, "Emergent sessions are no longer supported; use Google sign-in or password login")


# ---------------------------------------------------------------- helpers
async def audit(user, action, entity, entity_id, details):
    await db.audit_logs.insert_one({"id": nid(), "at": iso(), "user_id": user["id"], "user_name": user["name"],
                                    "role": user["role"], "action": action, "entity": entity,
                                    "entity_id": entity_id, "details": details})


async def notify(title, body, *, kind="info", user_id=None, roles_=None, warehouse_id=None, ref=None):
    await db.notifications.insert_one({"id": nid(), "at": iso(), "title": title, "body": body, "kind": kind,
                                       "user_id": user_id, "roles": roles_ or [], "warehouse_id": warehouse_id,
                                       "ref": ref, "read_by": []})


async def warehouse_totals(warehouse_id=None):
    match = {"warehouse_id": warehouse_id} if warehouse_id else {}
    rows = await db.stock.aggregate([{"$match": match},
                                     {"$group": {"_id": {"p": "$product_id", "w": "$warehouse_id"}, "qty": {"$sum": "$qty"}}}]).to_list(5000)
    return {(r["_id"]["p"], r["_id"]["w"]): r["qty"] for r in rows}


async def low_stock_list(warehouse_id=None):
    totals = await warehouse_totals(warehouse_id)
    prods = {p["id"]: p for p in await db.products.find({"archived": {"$ne": True}}, NOPROJ).to_list(5000)}
    whs = [warehouse_id] if warehouse_id else [w["id"] for w in await db.warehouses.find({}, NOPROJ).to_list(50)]
    out = []
    for pid, p in prods.items():
        for w in whs:
            q = totals.get((pid, w), 0)
            if q <= p["reorder_level"]:
                out.append({"product_id": pid, "sku": p["sku"], "name": p["name"], "warehouse_id": w,
                            "qty": q, "reorder_level": p["reorder_level"], "unit": p["unit"]})
    return sorted(out, key=lambda x: x["qty"] - x["reorder_level"])


async def check_low_stock(warehouse_id, product_ids):
    low = {x["product_id"]: x for x in await low_stock_list(warehouse_id)}
    for pid in product_ids:
        if pid in low:
            x = low[pid]
            await notify(f"Low stock: {x['sku']}", f"{x['name']} at {x['qty']} {x['unit']} in {warehouse_id} (reorder {x['reorder_level']})",
                         kind="warning", roles_=["manager", "admin"], warehouse_id=warehouse_id, ref={"type": "product", "id": pid})


async def zoho_settings():
    return await db.zoho_settings.find_one({"id": "default"}, NOPROJ) or {}


async def zoho_adjust(user, reason, warehouse_id, lines, ref):
    """lines: [{product_id, sku, delta}]; returns txn result, logs sync."""
    if INTERNAL:
        return {"txn_id": f"INTERNAL-{nid()}", "mode": "internal"}
    settings = await zoho_settings()
    wh = await db.warehouses.find_one({"id": warehouse_id}, NOPROJ)
    prods = {p["id"]: p for p in await db.products.find({"id": {"$in": [ln["product_id"] for ln in lines]}}, NOPROJ).to_list(500)}
    zlines = [{"zoho_item_id": prods[ln["product_id"]].get("zoho_item_id"), "sku": ln["sku"], "quantity_adjusted": ln["delta"]} for ln in lines]
    log = {"id": nid(), "at": iso(), "reason": reason, "warehouse_id": warehouse_id, "ref": ref, "lines": zlines, "user_name": user["name"]}
    try:
        res = await run_in_threadpool(zoho.create_adjustment, settings, reason=reason,
                                      warehouse_zoho_id=wh.get("zoho_warehouse_id", ""), lines=zlines,
                                      reference=f"DS-{ref.get('type', '')[:3].upper()}-{ref.get('id', '')[:8]}")
        log.update({"status": "success", "txn_id": res["txn_id"], "mode": res["mode"]})
        await db.zoho_sync_log.insert_one(log)
        return res
    except Exception as e:  # noqa: BLE001
        log.update({"status": "failed", "error": str(e)[:500]})
        await db.zoho_sync_log.insert_one(log)
        raise HTTPException(424, f"Zoho transaction failed: {str(e)[:200]}")


from domain.transfer.stock import available_filter, available_quantity


async def apply_stock(warehouse_id, bin_id, product_id, delta, *, mtype, ref, user, rig=None, driller=None, note=None, department=None, rig_id=None):
    if delta < 0:
        res = await db.stock.update_one({"warehouse_id": warehouse_id, "bin_id": bin_id, "product_id": product_id, "qty": {"$gte": -delta}, **available_filter(-delta)},
                                        {"$inc": {"qty": delta}})
        if res.modified_count == 0:
            return False
    else:
        await db.stock.update_one({"warehouse_id": warehouse_id, "bin_id": bin_id, "product_id": product_id},
                                  {"$inc": {"qty": delta}, "$setOnInsert": {"id": nid()}}, upsert=True)
    p = await db.products.find_one({"id": product_id, "archived": {"$ne": True}}, NOPROJ)
    b = await db.bins.find_one({"id": bin_id}, NOPROJ)
    await db.movements.insert_one({"id": nid(), "at": iso(), "type": mtype, "warehouse_id": warehouse_id, "bin_id": bin_id,
                                   "bin_code": b["code"] if b else None, "product_id": product_id, "sku": p["sku"], "product_name": p["name"], "unit": p.get("unit", "ea"),
                                   "delta": delta, "ref": ref, "user_name": user["name"], "rig_number": rig, "rig_id": rig_id, "department": department, "driller_name": driller, "note": note})
    return True


# ---------------------------------------------------------------- reference data
@api.get("/warehouses")
async def list_warehouses(user=Depends(current_user)):
    return await db.warehouses.find({}, NOPROJ).to_list(50)


@api.get("/rigs")
async def list_rigs(user=Depends(current_user)):
    return await db.rigs.find({}, NOPROJ).sort("number", 1).to_list(200)


class RigIn(BaseModel):
    classification: Literal["sonic", "geotechnical", "geoprobe"] | None = None
    number: str = Field(min_length=1, max_length=80)
    base_area: str = Field(default="", max_length=200)

    @field_validator("number")
    @classmethod
    def valid_rig_number(cls, value):
        value = value.strip().upper()
        if not value:
            raise ValueError("Enter a rig number")
        return value
    warehouse_id: Optional[WarehouseId] = None


@api.post("/rigs")
async def add_rig(body: RigIn, user=Depends(roles("admin", "manager"))):
    num = body.number
    warehouse = scope_wh(user, body.warehouse_id)
    if warehouse not in WAREHOUSE_IDS:
        raise HTTPException(422, "Choose the rig's home warehouse")
    if await db.rigs.find_one({"number": {"$regex": f"^{re.escape(num)}$", "$options": "i"}}):
        raise HTTPException(409, "Rig already exists")
    try:
        rig_legion_id = legion_code("rig", num)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if await db.rigs.find_one({"legion_id": rig_legion_id}):
        raise HTTPException(409, "This Legion rig already exists")
    doc = {"id": nid(), "legion_id": rig_legion_id, "created_at": iso(), "number": num, "warehouse_id": warehouse, "base_area": body.base_area.strip(), "classification": body.classification, "supervisor_id": None}
    try:
        await db.rigs.insert_one({"_id": f"rig-legion:{rig_legion_id}", **doc})
    except DuplicateKeyError:
        raise HTTPException(409, "Rig already exists")
    await audit(user, "rig.create", "rig", doc["id"], {"number": num, "warehouse_id": warehouse})
    return doc


@api.get("/drillers")
async def list_drillers(user=Depends(current_user)):
    return await db.users.find({"role": {"$in": list(RIG_ROLES)}, "active": True}, {"_id": 0, "id": 1, "name": 1, "warehouse_id": 1}).sort("name", 1).to_list(500)


# ---------------------------------------------------------------- users (admin)
class UserIn(BaseModel):
    email: str
    password: str = Field(min_length=8)
    name: str
    role: Role
    rig_id: Optional[str] = None
    rig_ids: Optional[List[str]] = Field(default=None, max_length=200)
    department: Optional[Literal["Maintenance", "SIS", "Legion", "Other"]] = None
    warehouse_id: Optional[str] = None


@api.get("/users")
async def list_users(user=Depends(roles("admin"))):
    return [public_user(u) for u in await db.users.find({}, NOPROJ).sort("name", 1).to_list(1000)]


@api.post("/users")
async def create_user(body: UserIn, user=Depends(roles("admin"))):
    email = body.email.strip().lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "Email already registered")
    affiliation = await assignment_values(db, body)
    doc = {"id": nid(), "email": email, "password_hash": bcrypt.hashpw(body.password.encode(), bcrypt.gensalt()).decode(),
           "name": body.name.strip(), **{key: affiliation[key] for key in ("role", "warehouse_id", "rig_id", "rig_ids", "department")}, "active": True, "created_at": iso()}
    if (await read_features(db))["flags"]["email_verification"]:
        doc["verification_required"] = True
    await db.users.insert_one(dict(doc))
    await audit(user, "user.create", "user", doc["id"], {"email": email, "role": body.role})
    return public_user(doc)


class JoinApprovalIn(BaseModel):
    password: str = Field(min_length=12, max_length=72)


@api.get("/join-requests")
async def list_join_requests(user=Depends(roles("admin"))):
    return await db.join_requests.aggregate([
        {"$sort": {"created_at": -1}},
        {"$lookup": {"from": "users", "localField": "email", "foreignField": "email", "as": "account"}},
        {"$match": {"account.0": {"$exists": False}}},
        {"$project": {"_id": 0, "account": 0}},
        {"$limit": 100},
    ]).to_list(100)


@api.post("/join-requests/{request_id}/approve")
async def approve_join_request(request_id: str, body: JoinApprovalIn, user=Depends(roles("admin"))):
    pending = await db.join_requests.find_one({"id": request_id}, NOPROJ)
    if not pending:
        raise HTTPException(404, "Join request not found")
    if len(body.password.encode()) > 72:
        raise HTTPException(422, "Temporary password must be at most 72 bytes")
    try:
        return await create_user(UserIn(
            email=pending["email"], name=pending["name"], password=body.password,
            role="driller", warehouse_id=pending["warehouse_id"],
        ), user)
    except DuplicateKeyError:
        raise HTTPException(409, "Email already registered")


@api.patch("/users/{uid}/toggle")
async def toggle_user(uid: str, user=Depends(roles("admin"))):
    u = await db.users.find_one({"id": uid}, NOPROJ)
    if not u:
        raise HTTPException(404, "User not found")
    if u["id"] == user["id"]:
        raise HTTPException(400, "You cannot deactivate yourself")
    await db.users.update_one({"id": uid}, {"$set": {"active": not u["active"]}})
    await audit(user, "user.toggle", "user", uid, {"active": not u["active"]})
    return {"ok": True}


# ---------------------------------------------------------------- products & bins
async def product_with_stock(p, warehouse_id=None):
    match = {"product_id": p["id"], **({"warehouse_id": warehouse_id} if warehouse_id else {})}
    rows = visible_stock(await db.stock.find(match, NOPROJ).to_list(500))
    bins = {b["id"]: b for b in await db.bins.find({"id": {"$in": [r["bin_id"] for r in rows]}}, NOPROJ).to_list(500)}
    return stock_summary(p, rows, bins)


def stock_summary(p, rows, bins):
    locs = [{**condition_fields(r), "bin_id": r["bin_id"], "bin_code": bins.get(r["bin_id"], {}).get("code"), "warehouse_id": r["warehouse_id"], "qty": r["qty"], "reserved_qty": r.get("transfer_reserved", 0), "available_qty": max(0, r["qty"] - r.get("transfer_reserved", 0))} for r in rows]
    totals = {}
    for loc in locs:
        totals[loc["warehouse_id"]] = totals.get(loc["warehouse_id"], 0) + loc["qty"]
    return {**p, "locations": locs, "totals": totals}


@api.patch("/products/{pid}/bin/{bid}/condition")
async def set_used_count(pid: str, bid: str, body: UsedCount, user=Depends(roles("admin", "manager"))):
    if not INTERNAL:
        raise HTTPException(409, "Condition editing requires internal inventory")
    return await mark_used(db, pid, bid, body, user, ensure_wh_access, audit, iso)


@api.get("/products")
async def list_products(q: str = "", warehouse_id: Optional[str] = None, user=Depends(current_user)):
    wh = scope_wh(user, warehouse_id) if user["role"] in STATE_ROLES else warehouse_id
    filt = {"archived": {"$ne": True}}
    if q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        filt["$or"] = [{"sku": rx}, {"name": rx}, {"description": rx}, {"terms": rx}, {"previous_skus": rx}]
    prods = await db.products.find(filt, NOPROJ).sort("sku", 1).to_list(None)
    match = {"product_id": {"$in": [p["id"] for p in prods]}}
    if wh:
        match["warehouse_id"] = wh
    rows = visible_stock(await db.stock.find(match, NOPROJ).to_list(None))
    bins = {b["id"]: b for b in await db.bins.find({"id": {"$in": list({r["bin_id"] for r in rows})}}, {"id": 1, "code": 1}).to_list(None)}
    grouped = {}
    for row in rows:
        grouped.setdefault(row["product_id"], []).append(row)
    return [stock_summary(p, grouped.get(p["id"], []), bins) for p in prods]


def _vocab(p):
    return set(re.findall(r"[a-z0-9]+", f"{p['sku']} {p['name']} {p.get('description', '')} {' '.join(p.get('terms') or [])}".lower())) | {p["sku"].lower()}


@api.get("/products/suggest")
async def suggest_products(q: str, warehouse_id: Optional[str] = None, user=Depends(current_user)):
    """Spelling helper: fuzzy matches + a corrected query (e.g. 'bentonit' -> 'bentonite')."""
    toks = [t for t in re.findall(r"[a-z0-9]+", q.lower()) if t]
    if not toks:
        return {"corrected": None, "items": []}
    prods = await db.products.find({"archived": {"$ne": True}}, NOPROJ).to_list(5000)
    vocab = set()
    for p in prods:
        vocab |= _vocab(p)
    vocab_l = sorted(vocab)
    fixed = [(get_close_matches(t, vocab_l, n=1, cutoff=0.6) or [t])[0] for t in toks]
    corrected = " ".join(fixed)
    scored = []
    for p in prods:
        words = _vocab(p)
        per = [max(SequenceMatcher(None, t, w).ratio() for w in words) for t in toks]
        score = sum(per) / len(per)
        if score >= 0.6:
            scored.append((score, p))
    scored.sort(key=lambda x: -x[0])
    wh = scope_wh(user, warehouse_id)
    items = [{**(await product_with_stock(p, wh)), "score": round(sc, 2)} for sc, p in scored[:5]]
    return {"corrected": corrected if corrected != " ".join(toks) else None, "items": items}


@api.get("/products/common")
async def common_products(warehouse_id: Optional[str] = None, rig: Optional[str] = None, kind: str = "request",
                          user=Depends(current_user)):
    """Most frequently requested (or received) items, optionally for a rig; padded with low-stock/seed items."""
    wh = scope_wh(user, warehouse_id)
    preferred = await preferred_products(db, user, wh, kind, product_with_stock)
    if preferred is not None:
        return preferred
    since = (now() - timedelta(days=120)).isoformat()
    coll = db.receipts if kind == "receive" else db.stock_requests
    match = {"created_at": {"$gte": since}, **({"warehouse_id": wh} if wh else {})}
    if kind != "receive":
        match["status"] = {"$in": ["pending", "approved"]}
        if rig:
            match["rig_number"] = rig
    rows = await coll.aggregate([{"$match": match}, {"$unwind": "$items"},
                                 {"$group": {"_id": "$items.product_id", "uses": {"$sum": 1}, "qty": {"$sum": "$items.qty"}}},
                                 {"$sort": {"uses": -1, "qty": -1}}, {"$limit": 8}]).to_list(8)
    ids = [r["_id"] for r in rows]
    uses = {r["_id"]: r["uses"] for r in rows}
    if len(ids) < 6:
        for p in await db.products.find({"id": {"$nin": ids}, "archived": {"$ne": True}}, NOPROJ).sort("sku", 1).to_list(6 - len(ids)):
            ids.append(p["id"])
    prods = {p["id"]: p for p in await db.products.find({"id": {"$in": ids}, "archived": {"$ne": True}}, NOPROJ).to_list(50)}
    return [{**(await product_with_stock(prods[i], wh)), "uses": uses.get(i, 0)} for i in ids if i in prods]


register_common_items(api, db, current_user, scope_wh, product_with_stock)
register_pick_list(api, db, current_user, scope_wh)

register_product_routes(api, db, current_user, roles, product_with_stock, ensure_wh_access, audit, iso, nid)


@api.get("/bins")
async def list_bins(warehouse_id: Optional[str] = None, user=Depends(current_user)):
    wh = scope_wh(user, warehouse_id)
    bins = await db.bins.find({"active": True, **({"warehouse_id": wh} if wh else {})}, NOPROJ).sort("code", 1).to_list(5000)
    counts = await bin_content_counts(db, bins)
    layouts = {warehouse: await read_layout(db, warehouse) for warehouse in {b["warehouse_id"] for b in bins}}
    positions = {warehouse: layout_codes(layout["sections"]) for warehouse, layout in layouts.items()}
    result = []
    for b in bins:
        try:
            section = positions[b["warehouse_id"]].get(canonical_location(b["code"]))
        except ValueError:
            section = None
        result.append({**b, **counts[b["id"]], "on_map": bool(section), "area": (section or {}).get("area", ""), "location_kind": (section or {}).get("kind", b.get("location_kind", "rack")), "location_name": (section or {}).get("name", ""), "section_aliases": (section or {}).get("aliases", []), "section_color": (section or {}).get("color"), "qr_payload": bin_qr_payload(b)})
    return result


from location_nickname import register_bin_nickname, register_bin_detail
register_bin_nickname(api, db, roles, ensure_wh_access, audit, iso)
register_bin_detail(api, db, roles, ensure_wh_access, audit, iso)
register_position_repair(api, db, roles, audit, iso, nid)

class BinIn(BaseModel):
    code: str = Field(min_length=1, max_length=80)
    warehouse_id: WarehouseId
    zone: str = ""
    description: str = ""
    name: str = ""


def bin_title(b):
    if b.get("name"):
        return b["name"].upper()
    parts = b["code"].split("-")
    seg = parts[-1]
    m = re.match(r"^[Bb](\d+)$", seg) if len(parts) >= 3 else None
    return f"BIN {m.group(1) if m else seg}".upper()


def bin_qr_payload(b):
    if PUBLIC_APP_URL:
        return f"{PUBLIC_APP_URL}/bin/{b['id']}?view=1"
    return f"BIN:{b['code']}"


@api.post("/bins")
async def create_bin(body: BinIn, user=Depends(roles("admin"))):
    ensure_wh_access(user, body.warehouse_id)
    try:
        code = canonical_location(body.code)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if await db.bins.find_one({"code": code, "warehouse_id": body.warehouse_id}):
        raise HTTPException(409, "Bin code already exists, including archived locations. Keep the existing location ID.")
    doc = {"id": nid(), "code": code, "warehouse_id": body.warehouse_id, "zone": body.zone, "description": body.description,
           "name": body.name.strip(), "active": True, "created_at": iso()}
    await db.bins.insert_one(dict(doc))
    await db.location_preferences.update_one({"_id": f"{user['id']}:{body.warehouse_id}"}, {"$set": {"warehouse_id": body.warehouse_id, "bin_id": doc["id"], "updated_at": iso()}}, upsert=True)
    await audit(user, "bin.create", "bin", doc["id"], {"code": code})
    return doc


class BinArchiveIn(BaseModel):
    model_config = {"extra": "forbid", "str_strip_whitespace": True}
    expected_code: str = Field(min_length=1, max_length=80)
    warehouse_id: WarehouseId
    reason: str = Field(min_length=3, max_length=500)


@api.delete("/bins/{bid}")
async def archive_bin(bid: str, body: BinArchiveIn, user=Depends(roles("admin"))):
    b = await db.bins.find_one({"id": bid}, NOPROJ)
    if not b:
        raise HTTPException(404, "Bin not found")
    ensure_wh_access(user, b["warehouse_id"])
    if body.expected_code != b["code"] or body.warehouse_id != b["warehouse_id"]:
        raise HTTPException(409, "Bin changed or confirmation does not match. Refresh and confirm the exact bin.")
    if not b.get("active"):
        return {"ok": True}
    if await db.stock.find_one({"bin_id": bid, "qty": {"$gt": 0}}) or (await bin_content_counts(db, [b]))[bid]["content_count"]:
        raise HTTPException(400, "Bin contains stock, stored equipment or pallets. Move its contents before archiving.")
    from domain.rig.consumable import has_consumable_balance
    if await has_consumable_balance(db,bin_id=bid):
        raise HTTPException(409, "Use or return rig consumables linked to this source bin before archiving it")
    independent_tools = await db.tool_stock.find({"bin_id": bid}).to_list(None)
    if any(row.get("qty", 0) > 0 or any(qty > 0 for qty in row.get("rig_tool_holdings", {}).values()) for row in independent_tools):
        raise HTTPException(409, "Move or return the tool inventory linked to this bin before archiving it")
    tool_rows = await db.stock.find({"bin_id": bid, "rig_tool_holdings": {"$exists": True}}).to_list(None)
    if any(any(qty > 0 for qty in row.get("rig_tool_holdings", {}).values()) for row in tool_rows):
        raise HTTPException(409, "Return rig-held tools linked to this bin before archiving it")
    if await db.equipment.find_one({"home_bin_id": bid, "archived": {"$ne": True}}):
        raise HTTPException(400, "Equipment still uses this home location. Reassign it before archiving.")
    if await db.warehouse_transfers.find_one({"status": {"$nin": ["received", "cancelled"]}, "$or": [{"source_bin": bid}, {"destination_bin": bid}]}):
        raise HTTPException(409, "An open warehouse transfer uses this bin. Complete or cancel the transfer before archiving.")
    await db.bins.update_one({"id": bid}, {"$set": {"active": False, "archived_at": iso(), "archived_by": user["id"], "archive_reason": body.reason}})
    await audit(user, "bin.archive", "bin", bid, {"code": b["code"], "warehouse_id": b["warehouse_id"], "reason": body.reason, "confirmed_code": body.expected_code})
    return {"ok": True}


async def resolve_bin_id(bid):
    seen = set()
    warehouse = None
    while bid and bid not in seen:
        seen.add(bid)
        b = await db.bins.find_one({"id": bid}, NOPROJ)
        if not b or warehouse and b["warehouse_id"] != warehouse:
            return None
        if not b.get("redirect_bin_id"):
            return b
        warehouse, bid = b["warehouse_id"], b["redirect_bin_id"]
    return None


@api.get("/bins/{bid}")
async def get_bin(bid: str, user=Depends(current_user)):
    b = await resolve_bin_id(bid)
    if not b:
        raise HTTPException(404, "Bin not found")
    rows = await db.stock.find({"bin_id": b["id"]}, NOPROJ).to_list(1000)
    prods = {p["id"]: p for p in await db.products.find({"id": {"$in": [r["product_id"] for r in rows]}, "archived": {"$ne": True}}, NOPROJ).to_list(1000)}
    items = [{**condition_fields(r), "product_id": r["product_id"], "sku": prods[r["product_id"]]["sku"], "name": prods[r["product_id"]]["name"],
              "description": prods[r["product_id"]]["description"], "unit": prods[r["product_id"]]["unit"], "qty": r["qty"]}
             for r in rows if r["product_id"] in prods and r["qty"] > 0]
    equipment = await db.equipment.find(stored_equipment_query([b["id"]]), {"_id": 0, "id": 1, "code": 1, "name": 1, "serial_number": 1}).to_list(1000)
    pallets = await db.pallet_allocations.find({"bin_id": b["id"], "status": "stored"}, NOPROJ).to_list(1000)
    tool_rows = await db.tool_stock.find({"bin_id": b["id"], "qty": {"$gt": 0}}, NOPROJ).to_list(1000)
    tool_catalogue = {tool["id"]: tool for tool in await db.tools.find({"id": {"$in": [row["tool_id"] for row in tool_rows]}}, NOPROJ).to_list(1000)}
    tools = [{"tool_id": row["tool_id"], "name": tool_catalogue[row["tool_id"]]["name"], "code": tool_catalogue[row["tool_id"]]["code"], "unit": tool_catalogue[row["tool_id"]].get("unit", "ea"), "quantity": row["qty"]} for row in tool_rows if row["tool_id"] in tool_catalogue]
    return {**b, "tools": tools, "equipment": equipment, "pallets": pallets, "title": bin_title(b), "items": sorted(items, key=lambda x: x["sku"]), "qr_payload": bin_qr_payload(b)}


def label_origin(request: Request):
    origin = request.headers.get("origin", "").rstrip("/")
    if not origin:
        ref = urlparse(request.headers.get("referer", ""))
        origin = f"{ref.scheme}://{ref.netloc}" if ref.netloc else ""
    return origin if origin in CORS_ORIGINS else ""


def current_qr_payload(payload: str, request: Request):
    parsed = urlparse(payload)
    origin = label_origin(request)
    if origin and re.fullmatch(r"/(?:bin|equipment)/[^/]+", parsed.path):
        return f"{origin}{parsed.path}" + (f"?{parsed.query}" if parsed.query else "")
    return payload


def qr_data_uri(payload: str, compact: bool = False) -> str:
    img = qrcode.make(payload, box_size=10, border=4 if compact else 2, error_correction=qrcode.constants.ERROR_CORRECT_L if compact else qrcode.constants.ERROR_CORRECT_M)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


@api.get("/qr")
async def qr(request: Request, payload: str, compact: bool = False, user=Depends(current_user)):
    payload = current_qr_payload(payload, request)
    parsed = urlparse(payload)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    match = re.fullmatch(r"/(bin|equipment|product|tool)/([^/]+)", parsed.path)
    if parsed.path == "/tool" and parse_qs(parsed.query).get("id"):
        kind, identity = "tool", parse_qs(parsed.query)["id"][0]
    elif match:
        kind, identity = match[1], unquote(match[2])
    else:
        kind, identity = None, None
    if kind and parsed.scheme in ("https", "http") and (origin in CORS_ORIGINS or origin == PUBLIC_APP_URL):
        item = await label_link.target(db, kind, identity, user, ensure_wh_access, resolve_bin_id)
        payload = (await label_link.links(db, origin, kind, [item["id"]]))[item["id"]]
    return {"payload": payload, "data_uri": qr_data_uri(payload, compact)}


@api.get("/bins-labels")
async def bin_labels(request: Request, warehouse_id: Optional[str] = None, ids: str = "", user=Depends(current_user)):
    wh = scope_wh(user, warehouse_id)
    filt = {"active": True, **({"warehouse_id": wh} if wh else {})}
    if ids:
        filt["id"] = {"$in": ids.split(",")}
    bins = await db.bins.find(filt, NOPROJ).sort("code", 1).to_list(500)
    section_color = {}
    for warehouse in {b["warehouse_id"] for b in bins}:
        section_color[warehouse] = {code: section["color"] for code, section in layout_codes((await read_layout(db, warehouse))["sections"]).items()}
    origin = label_origin(request) or PUBLIC_APP_URL
    short = await label_link.links(db, origin, "bin", [b["id"] for b in bins]) if origin else {}
    return [{"id": b["id"], "code": b["code"], "title": bin_title(b), "warehouse_id": b["warehouse_id"], "zone": b.get("zone", ""),
             "color": section_color[b["warehouse_id"]].get(b["code"]),
             "description": b.get("description", ""), "data_uri": qr_data_uri(short.get(b["id"]) or bin_qr_payload(b))} for b in bins]


@api.get("/scan/{payload:path}")
async def resolve_scan(payload: str, warehouse_id: Optional[str] = None, user=Depends(current_user)):
    raw = payload.strip()
    parsed = urlparse(raw)
    if parsed.path.startswith(("/q/", "q/")):
        token = parsed.path.lstrip("/").split("/", 1)[1]
        return await label_link.resolve(db, token, user, ensure_wh_access, resolve_bin_id)
    if parsed.scheme in {"http", "https"}:
        parts = [part for part in unquote(parsed.path).split("/") if part]
        if len(parts) == 2 and parts[0] == "product":
            product = await db.products.find_one({"id": parts[1], "archived": {"$ne": True}}, NOPROJ)
            if product: return {"type": "product", "id": product["id"], "code": product["sku"]}
        if parts == ["tool"]:
            code = parse_qs(parsed.query).get("code", [""])[0]
            tool = await db.tools.find_one({"code": code, "archived": {"$ne": True}}, NOPROJ)
            if tool:
                ensure_wh_access(user, warehouse_id or user.get("warehouse_id") or tool["warehouse_id"])
                return {"type": "tool", "id": tool["id"], "code": tool["code"]}
        if len(parts) == 2 and parts[0] == "equipment":
            e = await db.equipment.find_one({"id": parts[1], "archived": {"$ne": True}}, NOPROJ)
            if e:
                ensure_wh_access(user, e["warehouse_id"])
                return {"type": "equipment", "id": e["id"], "code": e["code"]}
        if len(parts) == 2 and parts[0] == "bin":
            b = await resolve_bin_id(parts[1])
            if b and b.get("active"):
                ensure_wh_access(user, b["warehouse_id"])
                return {"type": "bin", "id": b["id"], "code": b["code"]}
    code = raw.split(":", 1)[1] if ":" in raw else raw
    code = code.strip().upper()
    try:
        code = canonical_location(code)
    except ValueError:
        pass
    wh = scope_wh(user, warehouse_id or user.get("warehouse_id"))
    matches = await db.bins.find({"$or": [{"code": code}, {"aliases": code}], "active": True,
                                  **({"warehouse_id": wh} if wh else {})}, NOPROJ).to_list(2)
    if len(matches) > 1:
        raise HTTPException(409, "Select a warehouse to look up this bin code")
    if matches:
        b = matches[0]
        return {"type": "bin", "id": b["id"], "code": b["code"]}
    e = await db.equipment.find_one({"code": code, "archived": {"$ne": True}}, NOPROJ)
    if e:
        return {"type": "equipment", "id": e["id"], "code": e["code"]}
    p = await db.products.find_one({"sku": code, "archived": {"$ne": True}}, NOPROJ)
    if not p:
        p = await db.products.find_one({"previous_skus": code.upper(), "archived": {"$ne": True}}, NOPROJ)
    if p:
        return {"type": "product", "id": p["id"], "code": p["sku"]}
    raise HTTPException(404, f"No bin, equipment or SKU matches '{code}'")


# ---------------------------------------------------------------- stock requests
class ReqItem(BaseModel):
    product_id: str
    bin_id: str
    qty: int = Field(gt=0, le=10000)


class StockRequestIn(BaseModel):
    request_date: Optional[str] = Field(default=None, max_length=10)

    @field_validator("request_date")
    @classmethod
    def valid_request_date(cls, value):
        if value is None:
            return value
        from datetime import date
        return date.fromisoformat(value).isoformat()

    type: Literal["take", "return"]
    warehouse_id: WarehouseId
    driller_name: str = Field(min_length=1, max_length=100)
    assignment_type: Literal["rig", "department"] = "rig"
    rig_id: Optional[str] = None
    rig_number: str = ""
    department: Optional[str] = Field(default=None, max_length=80)
    items: List[ReqItem] = Field(min_length=1)
    notes: str = ""
    client_ref: str


@api.get("/request-options")
async def stock_request_options(warehouse_id: Optional[str] = None, user=Depends(current_user)):
    return await request_options(db, user, warehouse_id)


@api.post("/requests")
async def create_request(body: StockRequestIn, user=Depends(current_user)):
    ensure_wh_access(user, body.warehouse_id)
    recipient = await resolve_recipient(db, user, body)
    existing = await db.stock_requests.find_one({"client_ref": body.client_ref}, NOPROJ)
    if existing:
        if existing["submitted_by_id"] != user["id"]:
            raise HTTPException(409, "Request reference is already in use")
        same_lines = [(it["product_id"], it["bin_id"], it["qty"]) for it in existing["items"]] == [(it.product_id, it.bin_id, it.qty) for it in body.items]
        if (not same_lines or existing["type"] != body.type or existing["warehouse_id"] != body.warehouse_id
                or existing.get("rig_number", "") != recipient["rig_number"] or existing.get("department") != recipient["department"]
                or existing.get("request_date") != body.request_date
                or existing.get("driller_name") != body.driller_name or existing.get("notes", "") != body.notes):
            raise HTTPException(409, "This request was already submitted with different details")
        return existing
    if len({(it.product_id, it.bin_id) for it in body.items}) != len(body.items):
        raise HTTPException(422, "Combine repeated product and bin lines")
    items = []
    for it in body.items:
        p = await db.products.find_one({"id": it.product_id, "archived": {"$ne": True}}, NOPROJ)
        b = await db.bins.find_one({"id": it.bin_id, "warehouse_id": body.warehouse_id, "active": True}, NOPROJ)
        if not p or not b:
            raise HTTPException(400, "Invalid product or bin for this warehouse")
        items.append({"product_id": p["id"], "sku": p["sku"], "name": p["name"], "unit": p["unit"],
                      "bin_id": b["id"], "bin_code": b["code"], "qty": it.qty})
    doc = {"id": nid(), "number": f"SR-{now().strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}", "type": body.type,
           "warehouse_id": body.warehouse_id, "request_date": body.request_date, "driller_name": body.driller_name, **recipient,
           "submitted_by_id": user["id"], "submitted_by": user["name"], "items": items, "notes": body.notes,
           "status": "pending", "revision": 0, "client_ref": body.client_ref, "created_at": iso(), "decided_at": None,
           "decided_by": None, "decision_note": None, "zoho_txn_id": None, "zoho_mode": None,
           "history": [{"at": iso(), "status": "pending", "by": user["name"]}]}
    await db.stock_requests.insert_one(dict(doc))
    await audit(user, "request.create", "stock_request", doc["id"], {"number": doc["number"], "type": body.type, **recipient})
    await notify(f"New {body.type} request {doc['number']}", f"{body.driller_name} ({recipient_label(recipient)}) · {len(items)} line(s)",
                 kind="request", roles_=["manager", "admin", *(["maintenance_manager"] if recipient.get("department") == "Maintenance" else [])], warehouse_id=body.warehouse_id, ref={"type": "request", "id": doc["id"]})
    return doc


@api.get("/requests")
async def list_requests(status: Optional[str] = None, mine: bool = False, warehouse_id: Optional[str] = None, user=Depends(current_user)):
    filt = request_filter(user, scope_wh(user, warehouse_id), mine)
    if status and status != "all":
        filt["status"] = status
    return await db.stock_requests.find(filt, NOPROJ).sort("created_at", -1).to_list(300)


@api.get("/requests/{rid}")
async def get_request(rid: str, user=Depends(current_user)):
    r = await db.stock_requests.find_one({"id": rid}, NOPROJ)
    if not r:
        raise HTTPException(404, "Request not found")
    ensure_request_access(user, r)
    ensure_wh_access(user, r["warehouse_id"])
    stock = await db.stock.find({"warehouse_id": r["warehouse_id"], "product_id": {"$in": [it["product_id"] for it in r["items"]]}}, NOPROJ).to_list(10000)
    r["availability"] = [{"product_id": row["product_id"], "bin_id": row["bin_id"], "available_quantity": available_quantity(row)} for row in stock]
    if r["type"] == "take":
        r["shortage"] = purchase_shortage(r["items"], stock)
    return r


class RequestEditIn(StockRequestIn):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    expected_revision: int = Field(ge=0)
    preview_hash: Optional[str] = Field(default=None, max_length=64)
    reason: str = Field(min_length=3, max_length=500)
    confirm: Literal[True]


@api.patch("/requests/{rid}")
async def update_request(rid: str, body: RequestEditIn, user=Depends(current_user)):
    request = await get_request(rid, user)
    edit_identity = hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
    if any(event.get('change_id') == edit_identity and event.get('action') == 'edited' for event in request.get('history', [])):
        return await edit_request(db, request, body, user, resolve_recipient, iso)
    if request['status'] == 'approved':
        result = await adjust_request(db, request, body, user, resolve_recipient, iso, INTERNAL)
        try:
            await check_low_stock(request['warehouse_id'], list({line['product_id'] for line in request['items'] + result['items']}))
        except Exception:
            logging.exception('Approved request adjustment saved; low-stock alert check failed')
        return result
    return await edit_request(db, request, body, user, resolve_recipient, iso)


@api.post("/requests/{rid}/adjustment/preview")
async def preview_request_adjustment(rid: str, body: RequestEditIn, user=Depends(current_user)):
    request = await get_request(rid, user)
    permit_adjustment(request, user, INTERNAL)
    return await plan_adjustment(db, request, body, user, resolve_recipient)


class DecisionIn(BaseModel):
    expected_revision: Optional[int] = Field(default=None, ge=0)
    note: str = ""


@api.post("/requests/{rid}/purchase")
async def request_purchase(rid: str, user=Depends(roles("manager", "admin", "maintenance_manager"))):
    r = await get_request(rid, user)
    if r.get("purchase"):
        return r
    if r["type"] != "take" or r["status"] != "pending":
        raise HTTPException(409, "Only pending take requests can request a purchase")
    if not r.get("shortage"):
        raise HTTPException(409, "No warehouse shortage. Use available stock or review the selected bins.")
    draft = {"number": f"PUR-{r['number']}", "status": "draft", "items": r["shortage"],
             "created_at": iso(), "created_by": user["name"], "zoho_stock_changed": False}
    updated = await db.stock_requests.update_one(
        {"id": rid, "status": "pending", **revision_filter(r), "purchase": {"$exists": False}},
        {"$set": {"status": "awaiting_purchase", "purchase": draft},
         "$push": {"history": {"at": iso(), "status": "awaiting_purchase", "by": user["name"],
                                "note": f"Purchase draft {draft['number']} prepared for shortage only"}}})
    if not updated.modified_count:
        raise HTTPException(409, "Request changed. Refresh before continuing.")
    await audit(user, "request.purchase", "stock_request", rid, {"number": draft["number"]})
    await notify(f"Request {r['number']} awaiting purchase", "The warehouse is arranging the missing stock.",
                 kind="request", user_id=r["submitted_by_id"], ref={"type": "request", "id": rid})
    return await get_request(rid, user)


class PurchaseLinkIn(BaseModel):
    reference: str = Field(min_length=2, max_length=100)


@api.post("/requests/{rid}/purchase/link")
async def link_request_purchase(rid: str, body: PurchaseLinkIn, user=Depends(roles("manager", "admin"))):
    r = await get_request(rid, user)
    if r["status"] != "awaiting_purchase":
        raise HTTPException(409, "Request is not awaiting a purchase")
    order = await lookup_purchase_order(body.reference, user)
    if order.get("status", "").lower() in ("cancelled", "canceled", "void"):
        raise HTTPException(409, "This purchase order is cancelled")
    if order["mode"] != "live":
        raise HTTPException(409, "Link a real Zoho PO in Live mode; demo orders cannot fulfil this request")
    if r["purchase"].get("zoho_id"):
        if r["purchase"]["zoho_id"] == order["id"]:
            return r
        raise HTTPException(409, "A purchase order is already linked")
    for item in r["purchase"]["items"]:
        quantity = sum(line["ordered_qty"] for line in order["lines"] if line["product_id"] == item["product_id"])
        if quantity < item["qty"]:
            raise HTTPException(409, f"PO does not cover the purchase quantity for {item['sku']}")
    result = await db.stock_requests.update_one(
        {"id": rid, "status": "awaiting_purchase", **revision_filter(r), "purchase.zoho_id": {"$exists": False}},
        {"$set": {"purchase.zoho_id": order["id"], "purchase.zoho_number": order["number"], "purchase.status": "linked"},
         "$push": {"history": {"at": iso(), "status": "awaiting_purchase", "by": user["name"], "note": f"Linked Zoho PO {order['number']}"}}})
    if not result.modified_count:
        raise HTTPException(409, "Request changed. Refresh before continuing.")
    await audit(user, "request.purchase_link", "stock_request", rid, {"zoho_id": order["id"]})
    return await get_request(rid, user)


@api.post("/requests/{rid}/approve")
async def approve_request(rid: str, body: DecisionIn, user=Depends(roles("manager", "admin", "maintenance_manager"))):
    r = await db.stock_requests.find_one({"id": rid}, NOPROJ)
    if not r:
        raise HTTPException(404, "Request not found")
    ensure_wh_access(user, r["warehouse_id"])
    ensure_request_access(user, r)
    if body.expected_revision is not None and body.expected_revision != (r.get("revision") or 0):
        raise HTTPException(409, "Request changed; refresh and review its latest details before approval")
    if not INTERNAL and r["status"] == "awaiting_purchase" and not r.get("purchase", {}).get("zoho_id"):
        raise HTTPException(409, "Link the approved Zoho PO before fulfilling this purchase request")
    if r["status"] not in ("pending", "awaiting_purchase"):
        raise HTTPException(409, f"Request is already {r['status']}")
    # Compare the reviewed state so a concurrent purchase transition cannot be bypassed.
    locked = await db.stock_requests.find_one_and_update({"id": rid, "status": r["status"], **revision_filter(r)}, {"$set": {"status": "processing"}})
    if not locked:
        raise HTTPException(409, f"Request is already {r['status']}")
    sign = -1 if r["type"] == "take" else 1
    try:
        if sign < 0:
            for it in r["items"]:
                s = await db.stock.find_one({"product_id": it["product_id"], "bin_id": it["bin_id"]}, NOPROJ)
                if not s or s["qty"] < it["qty"]:
                    raise HTTPException(400, f"Insufficient stock for {it['sku']} in {it['bin_code']} (have {s['qty'] if s else 0})")
        res = await zoho_adjust(user, f"Stock {r['type']} {r['number']} ({recipient_label(r)})", r["warehouse_id"],
                                [{"product_id": it["product_id"], "sku": it["sku"], "delta": sign * it["qty"]} for it in r["items"]],
                                {"type": "request", "id": rid})
        applied = []
        for it in r["items"]:
            ok = await apply_stock(r["warehouse_id"], it["bin_id"], it["product_id"], sign * it["qty"], mtype=f"request_{r['type']}",
                                   ref={"type": "request", "id": rid, "number": r["number"]}, user=user,
                                   rig=r["rig_number"], driller=r["driller_name"], department=r.get("department"), rig_id=r.get("rig_id"))
            if not ok:
                for a in applied:  # compensate
                    await db.stock.update_one({"product_id": a["product_id"], "bin_id": a["bin_id"]}, {"$inc": {"qty": a["qty"]}})
                raise HTTPException(409, f"Stock changed during approval for {it['sku']}; please retry")
            applied.append(it)
    except HTTPException:
        await db.stock_requests.update_one({"id": rid}, {"$set": {"status": r["status"]}})
        raise
    await db.stock_requests.update_one({"id": rid}, {"$set": {
        "status": "approved", "decided_at": iso(), "decided_by": user["name"], "decision_note": body.note,
        "zoho_txn_id": res["txn_id"], "zoho_mode": res["mode"]},
        "$push": {"history": {"at": iso(), "status": "approved", "by": user["name"], "note": body.note}}})
    await audit(user, "request.approve", "stock_request", rid, {"number": r["number"], "zoho_txn_id": res["txn_id"]})
    await notify(f"Request {r['number']} approved", f"{user['name']} approved your {r['type']} request. Zoho txn {res['txn_id']}",
                 kind="success", user_id=r["submitted_by_id"], ref={"type": "request", "id": rid})
    await check_low_stock(r["warehouse_id"], [it["product_id"] for it in r["items"]])
    return await db.stock_requests.find_one({"id": rid}, NOPROJ)


@api.post("/requests/{rid}/reject")
async def reject_request(rid: str, body: DecisionIn, user=Depends(roles("manager", "admin", "maintenance_manager"))):
    r = await db.stock_requests.find_one({"id": rid}, NOPROJ)
    if not r:
        raise HTTPException(404, "Request not found")
    ensure_wh_access(user, r["warehouse_id"])
    ensure_request_access(user, r)
    if body.expected_revision is not None and body.expected_revision != (r.get("revision") or 0):
        raise HTTPException(409, "Request changed; refresh before rejecting")
    upd = await db.stock_requests.find_one_and_update({"id": rid, "status": "pending", **revision_filter(r)}, {"$set": {
        "status": "rejected", "decided_at": iso(), "decided_by": user["name"], "decision_note": body.note},
        "$push": {"history": {"at": iso(), "status": "rejected", "by": user["name"], "note": body.note}}})
    if not upd:
        raise HTTPException(409, f"Request is already {r['status']}")
    await audit(user, "request.reject", "stock_request", rid, {"number": r["number"], "note": body.note})
    await notify(f"Request {r['number']} rejected", body.note or f"{user['name']} rejected your request",
                 kind="error", user_id=r["submitted_by_id"], ref={"type": "request", "id": rid})
    return await db.stock_requests.find_one({"id": rid}, NOPROJ)


@api.post("/requests/{rid}/cancel")
async def cancel_request(rid: str, user=Depends(current_user)):
    upd = await db.stock_requests.find_one_and_update({"id": rid, "status": "pending", "submitted_by_id": user["id"]},
                                                      {"$set": {"status": "cancelled"},
                                                       "$push": {"history": {"at": iso(), "status": "cancelled", "by": user["name"]}}})
    if not upd:
        raise HTTPException(409, "Only your own pending requests can be cancelled")
    await audit(user, "request.cancel", "stock_request", rid, {})
    return {"ok": True}


# ---------------------------------------------------------------- receiving (goods in)
class ReceiptIn(BaseModel):
    received_date: Optional[date] = None
    @field_validator("reference")
    @classmethod
    def po_prefix(cls, value):
        suffix = re.sub(r"^(PO[-\s]*)+", "", value.strip(), flags=re.I).strip()
        return "PO-" + suffix if suffix else ""

    warehouse_id: str
    supplier: str = ""
    reference: str = ""
    notes: str = ""
    items: List[ReqItem] = Field(min_length=1)
    client_ref: str
    reorder_id: Optional[str] = None


@api.post("/receipts")
async def create_receipt(body: ReceiptIn, user=Depends(roles("manager", "admin"))):
    ensure_wh_access(user, body.warehouse_id)
    existing = await db.receipts.find_one({"client_ref": body.client_ref}, NOPROJ)
    if existing:
        return existing
    items = []
    for it in body.items:
        p = await db.products.find_one({"id": it.product_id, "archived": {"$ne": True}}, NOPROJ)
        b = await db.bins.find_one({"id": it.bin_id, "warehouse_id": body.warehouse_id, "active": True}, NOPROJ)
        if not p or not b:
            raise HTTPException(400, "Invalid product or bin for this warehouse")
        items.append({"product_id": p["id"], "sku": p["sku"], "name": p["name"], "unit": p["unit"],
                      "bin_id": b["id"], "bin_code": b["code"], "qty": it.qty})
    rid = nid()
    number = f"GR-{now().strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    res = await zoho_adjust(user, f"Goods received {number}{f' ({body.reference})' if body.reference else ''}", body.warehouse_id,
                            [{"product_id": it["product_id"], "sku": it["sku"], "delta": it["qty"]} for it in items], {"type": "receipt", "id": rid})
    for it in items:
        await apply_stock(body.warehouse_id, it["bin_id"], it["product_id"], it["qty"], mtype="receive",
                          ref={"type": "receipt", "id": rid, "number": number}, user=user, note=body.reference or body.supplier)
    doc = {"id": rid, "number": number, "warehouse_id": body.warehouse_id, "supplier": body.supplier, "reference": body.reference,
           "notes": body.notes, "items": items, "received_by": user["name"], "received_date": (body.received_date or now().astimezone(ZoneInfo("Australia/Brisbane")).date()).isoformat(), "created_at": iso(), "client_ref": body.client_ref,
           "zoho_txn_id": res["txn_id"], "zoho_mode": res["mode"], "reorder_id": body.reorder_id}
    await db.receipts.insert_one(dict(doc))
    if body.reorder_id:
        ro = await db.reorders.find_one({"id": body.reorder_id}, NOPROJ)
        if ro and ro["status"] in ("open", "ordered"):
            got = {}
            for it in items:
                got[it["product_id"]] = got.get(it["product_id"], 0) + it["qty"]
            new_items = [{**i, "received": i.get("received", 0) + got.get(i["product_id"], 0)} for i in ro["items"]]
            status = "received" if all(i["received"] >= i["qty"] for i in new_items) else "partial"
            await db.reorders.update_one({"id": ro["id"]}, {"$set": {"items": new_items, "status": status if status == "received" else ro["status"]},
                                                         "$push": {"history": {"at": iso(), "status": status, "by": user["name"], "note": number}}})
    await audit(user, "receipt.create", "receipt", rid, {"number": number, "lines": len(items), "zoho_txn_id": res["txn_id"]})
    await notify(f"Stock received {number}", f"{len(items)} line(s) into {body.warehouse_id}{f' from {body.supplier}' if body.supplier else ''}",
                 kind="success", roles_=["manager", "admin"], warehouse_id=body.warehouse_id, ref={"type": "receipt", "id": rid})
    return doc


@api.get("/receipts")
async def list_receipts(warehouse_id: Optional[str] = None, user=Depends(roles("manager", "admin"))):
    wh = scope_wh(user, warehouse_id)
    return await db.receipts.find({"warehouse_id": wh} if wh else {}, NOPROJ).sort("created_at", -1).to_list(200)


@api.get("/receipts/{receipt_id}")
async def receipt_detail(receipt_id: str, user=Depends(roles("manager", "admin"))):
    receipt = await db.receipts.find_one({"id": receipt_id}, NOPROJ)
    if not receipt:
        raise HTTPException(404, "Receipt not found")
    ensure_wh_access(user, receipt["warehouse_id"])
    return receipt


# ------------------------------------------------------ Zoho purchase receiving
def _demo_purchase_order():
    return {
        "purchaseorder_id": "PO-DEMO-10452-ID", "purchaseorder_number": "PO-DEMO-10452",
        "reference_number": "REF-DEMO-778", "vendor_name": "Core Supplies Australia",
        "status": "issued", "date": now().strftime("%Y-%m-%d"), "expected_delivery_date": now().strftime("%Y-%m-%d"),
        "location_id": "", "demo": True,
        "line_items": [
            {"line_item_id": "demo-line-DB-HQ-001", "item_id": "ZI-DB-HQ-001", "sku": "DB-HQ-001", "name": "HQ Diamond Core Bit", "unit": "ea", "quantity": 6, "quantity_received": 0},
            {"line_item_id": "demo-line-RD-HQ-3M", "item_id": "ZI-RD-HQ-3M", "sku": "RD-HQ-3M", "name": "HQ Drill Rod 3m", "unit": "ea", "quantity": 4, "quantity_received": 0},
            {"line_item_id": "demo-line-MUD-BENT-25", "item_id": "ZI-MUD-BENT-25", "sku": "MUD-BENT-25", "name": "Bentonite 25kg", "unit": "bag", "quantity": 3, "quantity_received": 0},
        ],
    }


async def _raw_purchase_orders():
    if INTERNAL:
        return [], "internal"
    settings = await zoho_settings()
    if not zoho.is_live(settings):
        if APP_ENV == "development":
            return [_demo_purchase_order()], "mock"
        raise HTTPException(400, "Connect Zoho in Live mode to load purchase orders")
    try:
        return await run_in_threadpool(zoho.list_purchase_orders, settings), "live"
    except zoho.ZohoError as exc:
        raise HTTPException(424, str(exc))


async def _purchase_order_detail(order_id: str):
    if INTERNAL:
        raise HTTPException(409, "Zoho purchase orders are disabled in internal mode; receive stock directly")
    if order_id == "PO-DEMO-10452-ID" and APP_ENV == "development":
        return _demo_purchase_order(), "mock"
    settings = await live_settings()
    try:
        return await run_in_threadpool(zoho.get_purchase_order, settings, order_id), "live"
    except zoho.ZohoError as exc:
        raise HTTPException(424, str(exc))


async def _local_order_received(order_id: str, line_id: str) -> int:
    docs = await db.receipts.find({"purchase_order_id": order_id}, {"items": 1}).to_list(1000)
    return sum(int(item.get("qty", 0)) for doc in docs for item in doc.get("items", [])
               if item.get("purchase_order_line_id") == line_id)


async def _normalize_purchase_order(raw: dict, mode: str):
    order_id = str(raw.get("purchaseorder_id") or raw.get("id") or "")
    warehouses = await db.warehouses.find({}, NOPROJ).to_list(20)
    location = str(raw.get("location_id") or "")
    warehouse_id = next((w["id"] for w in warehouses if location and str(w.get("zoho_warehouse_id") or "") == location), None)
    if mode == "mock":
        warehouse_id = "QLD"
    lines = []
    for index, item in enumerate(raw.get("line_items") or []):
        line_id = str(item.get("line_item_id") or item.get("purchaseorder_item_id") or f"{order_id}:{index}")
        item_id = str(item.get("item_id") or "")
        sku = (item.get("sku") or "").strip().upper()
        matchers = ([{"zoho_item_id": item_id}] if item_id else []) + ([{"sku": sku}] if sku else [])
        product = await db.products.find_one({"$or": matchers}, NOPROJ) if matchers else None
        ordered = max(0.0, float(item.get("quantity") or 0))
        zoho_received = max(0.0, float(item.get("quantity_received") or 0))
        whole_units = ordered.is_integer() and zoho_received.is_integer()
        if whole_units:
            ordered, zoho_received = int(ordered), int(zoho_received)
        local_received = await _local_order_received(order_id, line_id)
        lines.append({"line_id": line_id, "zoho_item_id": item_id, "product_id": product.get("id") if product else None,
                      "sku": sku or (product or {}).get("sku", ""), "name": item.get("name") or (product or {}).get("name", "Item"),
                      "unit": item.get("unit") or (product or {}).get("unit", "ea"), "ordered_qty": ordered, "whole_units": whole_units,
                      "zoho_received_qty": zoho_received, "local_received_qty": local_received,
                      "received_qty": zoho_received + local_received,
                      "remaining_qty": max(0, ordered - zoho_received - local_received)})
    return {"id": order_id, "number": raw.get("purchaseorder_number") or raw.get("number") or order_id,
            "reference_number": raw.get("reference_number") or "", "supplier": raw.get("vendor_name") or raw.get("supplier") or "",
            "status": raw.get("status") or "open", "date": raw.get("date") or "", "expected_delivery_date": raw.get("expected_delivery_date") or "",
            "warehouse_id": warehouse_id, "mode": mode, "lines": lines,
            "ordered_units": sum(line["ordered_qty"] for line in lines),
            "remaining_units": sum(line["remaining_qty"] for line in lines)}


@api.get("/purchase-orders")
async def list_purchase_orders(user=Depends(roles("manager", "admin"))):
    raw_orders, mode = await _raw_purchase_orders()
    output = []
    for raw in raw_orders[:200]:
        status = str(raw.get("status") or "").lower()
        if status in {"cancelled", "billed", "draft", "void"}:
            continue
        if raw.get("line_items"):
            order = await _normalize_purchase_order(raw, mode)
            if order["remaining_units"] <= 0:
                continue
        else:
            warehouses = await db.warehouses.find({}, NOPROJ).to_list(20)
            location = str(raw.get("location_id") or "")
            warehouse_id = next((w["id"] for w in warehouses if location and str(w.get("zoho_warehouse_id") or "") == location), None)
            order = {"id": str(raw.get("purchaseorder_id") or ""),
                     "number": raw.get("purchaseorder_number") or "", "reference_number": raw.get("reference_number") or "",
                     "supplier": raw.get("vendor_name") or "", "status": raw.get("status") or "open",
                     "date": raw.get("date") or "", "expected_delivery_date": raw.get("expected_delivery_date") or "",
                     "warehouse_id": warehouse_id, "mode": mode, "lines": [],
                     "ordered_units": None, "remaining_units": None}
        output.append(order)
    if user["role"] in REGIONAL_ROLES:
        output = [order for order in output if order.get("warehouse_id") in (None, user["warehouse_id"])]
    return sorted(output, key=lambda order: order.get("expected_delivery_date") or order.get("date") or "", reverse=False)


@api.get("/purchase-orders/lookup")
async def lookup_purchase_order(reference: str = Query(min_length=2, max_length=100), user=Depends(roles("manager", "admin"))):
    needle = reference.strip().casefold()
    if not needle:
        raise HTTPException(422, "Enter a purchase order number or reference")
    raw_orders, mode = await _raw_purchase_orders()
    raw = next((order for order in raw_orders if needle in {
        str(order.get("purchaseorder_number") or "").casefold(), str(order.get("reference_number") or "").casefold()
    }), None)
    if not raw:
        raise HTTPException(404, "No Zoho purchase order matched that reference")
    if mode == "live":
        raw, mode = await _purchase_order_detail(str(raw.get("purchaseorder_id")))
    order = await _normalize_purchase_order(raw, mode)
    if user["role"] in REGIONAL_ROLES and order.get("warehouse_id") not in (None, user["warehouse_id"]):
        raise HTTPException(403, "This order is mapped to another warehouse")
    return order


class POReceiveLine(BaseModel):
    line_id: str
    product_id: str
    bin_id: str
    qty: int = Field(gt=0, le=10000)


class POReceiveIn(BaseModel):
    received_date: Optional[date] = None
    warehouse_id: str
    client_ref: str = Field(min_length=8, max_length=100)
    notes: str = ""
    items: List[POReceiveLine] = Field(min_length=1)


@api.post("/purchase-orders/{order_id}/receive")
async def receive_purchase_order(order_id: str, body: POReceiveIn, user=Depends(roles("manager", "admin"))):
    ensure_wh_access(user, body.warehouse_id)
    try:
        await db.purchase_order_receiving_locks.insert_one({"_id": order_id, "client_ref": body.client_ref, "at": iso()})
    except DuplicateKeyError:
        lock = await db.purchase_order_receiving_locks.find_one({"_id": order_id})
        if not lock or lock["client_ref"] != body.client_ref:
            raise HTTPException(409, "Another receipt is being posted for this order. Finish or recover it before receiving again.")
    try:
        return await _receive_purchase_order_locked(order_id, body, user)
    finally:
        receipt = await db.receipts.find_one({"client_ref": body.client_ref}, NOPROJ)
        if not receipt or receipt.get("status") == "received":
            await db.purchase_order_receiving_locks.delete_one({"_id": order_id, "client_ref": body.client_ref})


async def _receive_purchase_order_locked(order_id, body, user):
    ensure_wh_access(user, body.warehouse_id)
    prior = await db.receipts.find_one({"client_ref": body.client_ref}, NOPROJ)
    if prior:
        if prior.get("purchase_order_id") != order_id or prior["warehouse_id"] != body.warehouse_id:
            raise HTTPException(409, "This receipt reference belongs to a different order or warehouse")
        return prior if prior.get("status") == "received" else await _post_purchase_order_receipt(prior, user)
    raw, mode = await _purchase_order_detail(order_id)
    if str(raw.get("status") or "").lower() in {"cancelled", "draft", "void"}:
        raise HTTPException(409, "This purchase order is not available for receiving")
    order = await _normalize_purchase_order(raw, mode)
    if order.get("warehouse_id") and order["warehouse_id"] != body.warehouse_id:
        raise HTTPException(400, "Selected warehouse does not match the purchase order")
    line_map = {line["line_id"]: line for line in order["lines"]}
    receipts = []
    seen = set()
    for received in body.items:
        line = line_map.get(received.line_id)
        if not line or received.line_id in seen:
            raise HTTPException(400, "Invalid or repeated purchase order line")
        seen.add(received.line_id)
        if not line["whole_units"]:
            raise HTTPException(400, "Fractional order quantities require receiving review; this scanner counts whole units")
        if not line["product_id"] or line["product_id"] != received.product_id:
            raise HTTPException(400, f"{line['sku'] or line['name']} is not linked to a local stock item")
        if received.qty > line["remaining_qty"]:
            raise HTTPException(409, f"{line['sku']}: only {line['remaining_qty']} outstanding")
        product = await db.products.find_one({"id": received.product_id, "archived": {"$ne": True}}, NOPROJ)
        bin_doc = await db.bins.find_one({"id": received.bin_id, "warehouse_id": body.warehouse_id, "active": True}, NOPROJ)
        if not product or not bin_doc:
            raise HTTPException(400, "Choose a valid product and active bin in this warehouse")
        receipts.append({"product_id": product["id"], "sku": product["sku"], "name": product["name"], "unit": product["unit"],
                         "bin_id": bin_doc["id"], "bin_code": bin_doc["code"], "qty": received.qty,
                         "purchase_order_line_id": received.line_id})
    receipt_id = nid()
    receipt_number = f"GR-{now().strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    doc = {"id": receipt_id, "number": receipt_number, "warehouse_id": body.warehouse_id,
           "supplier": order["supplier"], "reference": order["number"], "purchase_order_id": order_id,
           "purchase_order_number": order["number"], "notes": body.notes, "items": receipts,
           "received_by": user["name"], "received_date": (body.received_date or now().astimezone(ZoneInfo("Australia/Brisbane")).date()).isoformat(), "created_at": iso(), "client_ref": body.client_ref,
           "zoho_txn_id": "LOCAL-ONLY", "zoho_mode": "local_only", "status": "posting"}
    try:
        await db.receipts.insert_one(dict(doc))
    except DuplicateKeyError:
        return await _receive_purchase_order_locked(order_id, body, user)
    return await _post_purchase_order_receipt(doc, user)


async def _post_purchase_order_receipt(doc, user):
    """Resume a durable receipt; each stock row atomically remembers applied lines."""
    for item in doc["items"]:
        key = f"{doc['id']}:{item['purchase_order_line_id']}"
        stock_key = {"warehouse_id": doc["warehouse_id"], "bin_id": item["bin_id"], "product_id": item["product_id"]}
        await db.stock.update_one(stock_key, {"$setOnInsert": {"id": nid(), "qty": 0}}, upsert=True)
        await db.stock.update_one({**stock_key, "po_receipt_keys": {"$ne": key}},
                                  {"$inc": {"qty": item["qty"]}, "$addToSet": {"po_receipt_keys": key}})
        await db.movements.update_one({"id": key}, {"$setOnInsert": {
            "id": key, "at": doc["created_at"], "type": "receive", **stock_key,
            "bin_code": item["bin_code"], "sku": item["sku"], "product_name": item["name"], "delta": item["qty"],
            "ref": {"type": "receipt", "id": doc["id"], "number": doc["number"]},
            "user_name": doc["received_by"], "note": f"Zoho PO {doc['reference']}"}}, upsert=True)
    await db.audit_logs.update_one({"id": f"po-receipt:{doc['id']}"}, {"$setOnInsert": {
        "id": f"po-receipt:{doc['id']}", "at": doc["created_at"], "user_id": user["id"], "user_name": doc["received_by"],
        "role": user["role"], "action": "purchase_order.receive_local", "entity": "receipt", "entity_id": doc["id"],
        "details": {"purchase_order": doc["reference"], "number": doc["number"], "zoho_stock_changed": False}}}, upsert=True)
    await db.receipts.update_one({"id": doc["id"]}, {"$set": {"status": "received"}})
    doc["status"] = "received"
    return doc


# ---------------------------------------------------------------- rig kits
class KitItem(BaseModel):
    product_id: str
    qty: int = Field(gt=0, le=10000)


class KitIn(BaseModel):
    name: str
    rig_number: str
    warehouse_id: str
    items: List[KitItem] = Field(min_length=1)


async def kit_doc(body: KitIn, user):
    ensure_wh_access(user, body.warehouse_id)
    if not await db.rigs.find_one({"number": body.rig_number}):
        raise HTTPException(400, "Unknown rig number")
    items = []
    for it in body.items:
        p = await db.products.find_one({"id": it.product_id, "archived": {"$ne": True}}, NOPROJ)
        if not p:
            raise HTTPException(400, "Unknown product in kit")
        items.append({"product_id": p["id"], "sku": p["sku"], "name": p["name"], "unit": p["unit"], "qty": it.qty})
    return {"name": body.name.strip() or f"{body.rig_number} kit", "rig_number": body.rig_number,
            "warehouse_id": body.warehouse_id, "items": items, "updated_by": user["name"], "updated_at": iso()}


async def enrich_kit(k):
    """Attach the best bin (most stock) in the kit's warehouse for each item."""
    out = []
    for it in k["items"]:
        best = await db.stock.find({"product_id": it["product_id"], "warehouse_id": k["warehouse_id"]}, NOPROJ).sort("qty", -1).to_list(1)
        b = await db.bins.find_one({"id": best[0]["bin_id"]}, NOPROJ) if best else None
        out.append({**it, "bin_id": b["id"] if b else None, "bin_code": b["code"] if b else None, "avail": best[0]["qty"] if best else 0})
    return {**k, "items": out, "short": sum(1 for i in out if i["avail"] < i["qty"])}


@api.get("/kits")
async def list_kits(rig: Optional[str] = None, warehouse_id: Optional[str] = None, user=Depends(current_user)):
    wh = scope_wh(user, warehouse_id)
    filt = {**({"warehouse_id": wh} if wh else {}), **({"rig_number": rig} if rig else {})}
    kits = await db.rig_kits.find({**filt, "archived": {"$ne": True}}, NOPROJ).sort([("rig_number", 1), ("name", 1)]).to_list(500)
    return [await enrich_kit(k) for k in kits]


@api.get("/kits/{kid}")
async def get_kit(kid: str, user=Depends(current_user)):
    k = await db.rig_kits.find_one({"id": kid, "archived": {"$ne": True}}, NOPROJ)
    if not k:
        raise HTTPException(404, "Kit not found")
    ensure_wh_access(user, k["warehouse_id"])
    return await enrich_kit(k)


@api.post("/kits")
async def create_kit(body: KitIn, user=Depends(roles("manager", "admin"))):
    doc = {"id": nid(), **(await kit_doc(body, user)), "created_at": iso()}
    await db.rig_kits.insert_one(dict(doc))
    await audit(user, "kit.create", "kit", doc["id"], {"name": doc["name"], "rig": doc["rig_number"]})
    return doc


@api.put("/kits/{kid}")
async def update_kit(kid: str, body: KitIn, user=Depends(roles("manager", "admin"))):
    k = await db.rig_kits.find_one({"id": kid, "archived": {"$ne": True}}, NOPROJ)
    if not k:
        raise HTTPException(404, "Kit not found")
    ensure_wh_access(user, k["warehouse_id"])
    upd = await kit_doc(body, user)
    await db.rig_kits.update_one({"id": kid, "archived": {"$ne": True}}, {"$set": {**upd, "updated_at": iso()}})
    await audit(user, "kit.update", "kit", kid, {"name": upd["name"]})
    return await db.rig_kits.find_one({"id": kid, "archived": {"$ne": True}}, NOPROJ)


@api.delete("/kits/{kid}")
async def delete_kit(kid: str, user=Depends(roles("manager", "admin"))):
    k = await db.rig_kits.find_one({"id": kid, "archived": {"$ne": True}}, NOPROJ)
    if not k:
        raise HTTPException(404, "Kit not found")
    ensure_wh_access(user, k["warehouse_id"])
    await db.rig_kits.update_one({"id": kid}, {"$set": {"archived": True, "deleted_at": iso(), "deleted_by": user["id"]}})
    await audit(user, "kit.archive", "kit", kid, {"name": k["name"]})
    return {"ok": True}


# ---------------------------------------------------------------- trips (calendar of planned driller trips)
class TripItem(BaseModel):
    product_id: str
    qty: int = Field(gt=0, le=10000)


class TripIn(BaseModel):
    warehouse_id: str
    driller_name: str
    rig_number: str
    site: str = ""
    address: str = Field(default="", max_length=500)
    start_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    end_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    notes: str = ""
    items: List[TripItem] = Field(min_length=1)


RESERVING = ["approved", "prepared"]


@api.get("/inventory-enquiry")
async def enquiry(warehouse_id: WarehouseId | None = None, include_rigs: bool = False, user=Depends(roles("admin", "manager"))):
    return await inventory_enquiry(db, user, scope_wh(user, warehouse_id), iso, RESERVING, include_rigs)


async def reserved_qty(product_id, warehouse_id, exclude_trip=None):
    rows = await db.trips.aggregate([
        {"$match": {"warehouse_id": warehouse_id, "status": {"$in": RESERVING}, **({"id": {"$ne": exclude_trip}} if exclude_trip else {})}},
        {"$unwind": "$items"}, {"$match": {"items.product_id": product_id}},
        {"$group": {"_id": None, "q": {"$sum": "$items.qty"}}}]).to_list(1)
    transfer = await db.stock.aggregate([
        {"$match": {"product_id": product_id, "warehouse_id": warehouse_id}},
        {"$group": {"_id": None, "q": {"$sum": "$transfer_reserved"}}}
    ]).to_list(1)
    return (rows[0]["q"] if rows else 0) + (transfer[0]["q"] if transfer else 0)


from domain.transfer.route import register_warehouse_transfer
warehouse_transfer_service = register_warehouse_transfer(api, db, roles, ensure_wh_access, iso, nid, reserved_qty)

from domain.product.transfer import register_transfer

resume_stock_transfers = register_transfer(api, db, roles, ensure_wh_access, iso, nid, reserved_qty)


async def enrich_trip(t):
    totals = await warehouse_totals(t["warehouse_id"])
    items = []
    for it in t["items"]:
        on_hand = totals.get((it["product_id"], t["warehouse_id"]), 0)
        reserved = await reserved_qty(it["product_id"], t["warehouse_id"], exclude_trip=t["id"])
        avail = max(0, on_hand - reserved)
        items.append({**it, "on_hand": on_hand, "reserved_other": reserved, "available": avail, "short": max(0, it["qty"] - avail)})
    reorders = await db.reorders.find({"trip_id": t["id"]}, NOPROJ).sort("created_at", -1).to_list(20)
    return {**t, "items": items, "short_lines": sum(1 for i in items if i["short"]), "reorders": reorders}


async def trip_items(body_items):
    out = []
    for it in body_items:
        p = await db.products.find_one({"id": it.product_id, "archived": {"$ne": True}}, NOPROJ)
        if not p:
            raise HTTPException(400, "Unknown product")
        out.append({"product_id": p["id"], "sku": p["sku"], "name": p["name"], "unit": p["unit"], "qty": it.qty})
    return out


def _check_dates(body):
    if body.end_date < body.start_date:
        raise HTTPException(400, "End date must be on or after start date")


async def get_trip_or_404(tid, user):
    t = await db.trips.find_one({"id": tid}, NOPROJ)
    if not t:
        raise HTTPException(404, "Trip not found")
    if user["role"] in FIELD_ROLES and t["driller_id"] != user["id"]:
        raise HTTPException(403, "Not your trip")
    ensure_wh_access(user, t["warehouse_id"])
    return t


@api.post("/trips")
async def create_trip(body: TripIn, user=Depends(current_user)):
    _check_dates(body)
    ensure_wh_access(user, body.warehouse_id)
    doc = {"id": nid(), "number": f"TR-{now().strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}", **body.model_dump(exclude={"items"}),
           "items": await trip_items(body.items), "driller_id": user["id"], "created_by": user["name"], "status": "pending",
           "created_at": iso(), "issued_request_id": None, "history": [{"at": iso(), "status": "pending", "by": user["name"]}]}
    await db.trips.insert_one(dict(doc))
    await audit(user, "trip.create", "trip", doc["id"], {"number": doc["number"], "start": body.start_date})
    await notify(f"Trip planned {doc['number']}", f"{body.driller_name} · {body.rig_number} · {body.start_date} → {body.end_date} · {len(doc['items'])} item(s)",
                 kind="request", roles_=["manager", "admin"], warehouse_id=body.warehouse_id, ref={"type": "trip", "id": doc["id"]})
    return doc


@api.put("/trips/{tid}")
async def update_trip(tid: str, body: TripIn, user=Depends(current_user)):
    t = await get_trip_or_404(tid, user)
    if t["status"] not in ("pending", "rejected"):
        raise HTTPException(409, f"Trip is {t['status']}; only pending or rejected trips can be edited")
    _check_dates(body)
    upd = {**body.model_dump(exclude={"items"}), "items": await trip_items(body.items), "status": "pending"}
    await db.trips.update_one({"id": tid}, {"$set": upd, "$push": {"history": {"at": iso(), "status": "pending", "by": user["name"], "note": "edited"}}})
    await audit(user, "trip.update", "trip", tid, {})
    return await db.trips.find_one({"id": tid}, NOPROJ)


@api.get("/trips")
async def list_trips(start: Optional[str] = None, end: Optional[str] = None, status: Optional[str] = None,
                     warehouse_id: Optional[str] = None, user=Depends(current_user)):
    filt = {}
    if user["role"] in FIELD_ROLES:
        filt["driller_id"] = user["id"]
    else:
        wh = scope_wh(user, warehouse_id)
        if wh:
            filt["warehouse_id"] = wh
    if start and end:  # overlap with range
        filt["start_date"] = {"$lte": end}
        filt["end_date"] = {"$gte": start}
    if status and status != "all":
        filt["status"] = status
    return await db.trips.find(filt, NOPROJ).sort("start_date", 1).to_list(500)


@api.get("/trips/{tid}")
async def get_trip(tid: str, user=Depends(current_user)):
    return await enrich_trip(await get_trip_or_404(tid, user))


async def trip_transition(tid, user, frm, to, note="", extra=None):
    upd = await db.trips.find_one_and_update({"id": tid, "status": {"$in": frm}}, {
        "$set": {"status": to, **(extra or {})}, "$push": {"history": {"at": iso(), "status": to, "by": user["name"], "note": note}}})
    if not upd:
        t = await db.trips.find_one({"id": tid}, NOPROJ)
        raise HTTPException(409, f"Trip is {t['status'] if t else 'missing'}")
    await audit(user, f"trip.{to}", "trip", tid, {"note": note})
    return upd


@api.post("/trips/{tid}/approve")
async def approve_trip(tid: str, body: DecisionIn, user=Depends(roles("manager", "admin"))):
    t = await get_trip_or_404(tid, user)
    await trip_transition(tid, user, ["pending"], "approved", body.note)
    await notify(f"Trip {t['number']} approved", f"Stock for {t['start_date']} is reserved{f': {body.note}' if body.note else ''}",
                 kind="success", user_id=t["driller_id"], ref={"type": "trip", "id": tid})
    return await enrich_trip(await db.trips.find_one({"id": tid}, NOPROJ))


@api.post("/trips/{tid}/reject")
async def reject_trip(tid: str, body: DecisionIn, user=Depends(roles("manager", "admin"))):
    t = await get_trip_or_404(tid, user)
    await trip_transition(tid, user, ["pending", "approved"], "rejected", body.note)
    await notify(f"Trip {t['number']} rejected", body.note or "Contact your warehouse manager", kind="error", user_id=t["driller_id"], ref={"type": "trip", "id": tid})
    return await enrich_trip(await db.trips.find_one({"id": tid}, NOPROJ))


@api.post("/trips/{tid}/prepare")
async def prepare_trip(tid: str, body: DecisionIn, user=Depends(roles("manager", "admin"))):
    t = await get_trip_or_404(tid, user)
    await trip_transition(tid, user, ["approved"], "prepared", body.note)
    await notify(f"Trip {t['number']} packed & ready", f"Collect from {t['warehouse_id']} warehouse", kind="success", user_id=t["driller_id"], ref={"type": "trip", "id": tid})
    return await enrich_trip(await db.trips.find_one({"id": tid}, NOPROJ))


@api.post("/trips/{tid}/cancel")
async def cancel_trip(tid: str, user=Depends(current_user)):
    t = await get_trip_or_404(tid, user)
    if user["role"] in FIELD_ROLES and t["status"] != "pending":
        raise HTTPException(409, "Ask a manager to cancel an approved trip")
    await trip_transition(tid, user, ["pending", "approved", "prepared", "rejected"], "cancelled")
    return {"ok": True}


@api.post("/trips/{tid}/issue")
async def issue_trip(tid: str, user=Depends(roles("manager", "admin"))):
    """Hand stock over: creates a take request from the trip and approves it (Zoho first, then stock)."""
    t = await enrich_trip(await get_trip_or_404(tid, user))
    if t["status"] not in RESERVING:
        raise HTTPException(409, f"Trip is {t['status']}; approve it first")
    lines = []
    for it in t["items"]:
        need = it["qty"]
        for r in await db.stock.find({"product_id": it["product_id"], "warehouse_id": t["warehouse_id"], "qty": {"$gt": 0}}, NOPROJ).sort("qty", -1).to_list(50):
            if need <= 0:
                break
            take = min(need, r["qty"])
            b = await db.bins.find_one({"id": r["bin_id"]}, NOPROJ)
            lines.append({"product_id": it["product_id"], "sku": it["sku"], "name": it["name"], "unit": it["unit"],
                          "bin_id": r["bin_id"], "bin_code": b["code"] if b else "", "qty": take})
            need -= take
        if need > 0:
            raise HTTPException(400, f"Not enough {it['sku']} on hand ({it['on_hand']}); reorder or reduce the trip")
    rid = nid()
    req = {"id": rid, "number": f"SR-{now().strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}", "type": "take",
           "warehouse_id": t["warehouse_id"], "driller_name": t["driller_name"], "rig_number": t["rig_number"],
           "submitted_by_id": t["driller_id"], "submitted_by": t["created_by"], "items": lines, "notes": f"Trip {t['number']} · {t['site']}",
           "status": "pending", "client_ref": f"trip-{tid}", "created_at": iso(), "decided_at": None, "decided_by": None,
           "decision_note": None, "zoho_txn_id": None, "zoho_mode": None, "trip_id": tid,
           "history": [{"at": iso(), "status": "pending", "by": user["name"], "note": f"from trip {t['number']}"}]}
    existing = await db.stock_requests.find_one({"client_ref": req["client_ref"]}, NOPROJ)
    if existing:
        rid = existing["id"]
    else:
        await db.stock_requests.insert_one(dict(req))
    done = await approve_request(rid, DecisionIn(note=f"Issued for trip {t['number']}"), user)
    await trip_transition(tid, user, RESERVING, "issued", extra={"issued_request_id": rid, "issued_at": iso()})
    return {"trip_id": tid, "request": done}


class ReorderIn(BaseModel):
    items: List[TripItem] = []  # empty -> all shortages
    supplier: str = ""
    notes: str = ""


@api.post("/trips/{tid}/reorder")
async def reorder_trip(tid: str, body: ReorderIn, user=Depends(roles("manager", "admin"))):
    t = await enrich_trip(await get_trip_or_404(tid, user))
    if body.items:
        items = await trip_items(body.items)
    else:
        items = [{k: i[k] for k in ("product_id", "sku", "name", "unit")} | {"qty": i["short"]} for i in t["items"] if i["short"] > 0]
    if not items:
        raise HTTPException(400, "Nothing is short for this trip")
    return await make_reorder(user, t["warehouse_id"], items, body.supplier, body.notes, trip=t)


async def make_reorder(user, warehouse_id, items, supplier="", notes="", trip=None):
    doc = {"id": nid(), "number": f"RO-{now().strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}", "warehouse_id": warehouse_id,
           "items": [{**i, "received": 0} for i in items], "supplier": supplier, "notes": notes, "status": "open",
           "trip_id": trip["id"] if trip else None, "trip_number": trip["number"] if trip else None,
           "needed_by": trip["start_date"] if trip else None, "created_by": user["name"], "created_at": iso(),
           "history": [{"at": iso(), "status": "open", "by": user["name"]}]}
    await db.reorders.insert_one(dict(doc))
    await audit(user, "reorder.create", "reorder", doc["id"], {"number": doc["number"], "trip": doc["trip_number"]})
    await notify(f"Reorder {doc['number']} raised", f"{len(items)} line(s) for {warehouse_id}" + (f" · trip {trip['number']} on {trip['start_date']}" if trip else ""),
                 kind="warning", roles_=["manager", "admin"], warehouse_id=warehouse_id, ref={"type": "reorder", "id": doc["id"]})
    return doc


class ReorderNewIn(BaseModel):
    warehouse_id: str
    items: List[TripItem] = Field(min_length=1)
    supplier: str = ""
    notes: str = ""


@api.post("/reorders")
async def create_reorder(body: ReorderNewIn, user=Depends(roles("manager", "admin"))):
    ensure_wh_access(user, body.warehouse_id)
    return await make_reorder(user, body.warehouse_id, await trip_items(body.items), body.supplier, body.notes)


@api.get("/reorders")
async def list_reorders(status: Optional[str] = None, warehouse_id: Optional[str] = None, user=Depends(roles("manager", "admin"))):
    wh = scope_wh(user, warehouse_id)
    filt = {**({"warehouse_id": wh} if wh else {}), **({"status": status} if status and status != "all" else {})}
    return await db.reorders.find(filt, NOPROJ).sort("created_at", -1).to_list(300)


@api.get("/reorders/{oid}")
async def get_reorder(oid: str, user=Depends(roles("manager", "admin"))):
    r = await db.reorders.find_one({"id": oid}, NOPROJ)
    if not r:
        raise HTTPException(404, "Reorder not found")
    ensure_wh_access(user, r["warehouse_id"])
    return r


class ReorderStatusIn(BaseModel):
    status: Literal["ordered", "cancelled"]
    note: str = ""


@api.post("/reorders/{oid}/status")
async def reorder_status(oid: str, body: ReorderStatusIn, user=Depends(roles("manager", "admin"))):
    r = await get_reorder(oid, user)
    allowed = {"ordered": ["open"], "cancelled": ["open", "ordered"]}[body.status]
    upd = await db.reorders.find_one_and_update({"id": oid, "status": {"$in": allowed}}, {"$set": {"status": body.status},
                                                "$push": {"history": {"at": iso(), "status": body.status, "by": user["name"], "note": body.note}}})
    if not upd:
        raise HTTPException(409, f"Reorder is {r['status']}")
    await audit(user, f"reorder.{body.status}", "reorder", oid, {"note": body.note})
    return await db.reorders.find_one({"id": oid}, NOPROJ)


from domain.usage.route import register_usage
register_usage(api, db, roles, scope_wh)


# ---------------------------------------------------------------- stock trace (full history of one product)
@api.get("/products/{pid}/trace")
async def product_trace(pid: str, warehouse_id: Optional[str] = None, user=Depends(current_user)):
    p = await db.products.find_one({"id": pid, "archived": {"$ne": True}}, NOPROJ)
    if not p:
        raise HTTPException(404, "Product not found")
    wh = scope_wh(user, warehouse_id)
    whf = {"warehouse_id": wh} if wh else {}
    from domain.rig.consumable_correction import WAREHOUSE_HISTORY
    moves = await db.movements.find({"product_id": pid, **whf, **WAREHOUSE_HISTORY}, NOPROJ).sort("at", -1).to_list(500)
    # running balance (newest first): walk backwards from current totals
    totals = await warehouse_totals(wh)
    bal = {w: totals.get((pid, w), 0) for w in (list(WAREHOUSE_IDS) if not wh else [wh])}
    for m in moves:
        m["balance_after"] = bal.get(m["warehouse_id"], 0)
        bal[m["warehouse_id"]] = bal.get(m["warehouse_id"], 0) - m["delta"]
    trips = await db.trips.find({"items.product_id": pid, "status": {"$in": ["pending", *RESERVING]}, **whf}, NOPROJ).sort("start_date", 1).to_list(100)
    reservations = [{"trip_id": t["id"], "number": t["number"], "status": t["status"], "start_date": t["start_date"], "warehouse_id": t["warehouse_id"],
                     "driller_name": t["driller_name"], "rig_number": t["rig_number"],
                     "qty": sum(i["qty"] for i in t["items"] if i["product_id"] == pid)} for t in trips]
    ros = await db.reorders.find({"items.product_id": pid, "status": {"$in": ["open", "ordered"]}, **whf}, NOPROJ).sort("created_at", -1).to_list(50)
    reorders = [{"id": r["id"], "number": r["number"], "status": r["status"], "warehouse_id": r["warehouse_id"], "needed_by": r.get("needed_by"),
                 "qty": sum(i["qty"] - i.get("received", 0) for i in r["items"] if i["product_id"] == pid)} for r in ros]
    full = await product_with_stock(p, wh)
    return {"product": full, "movements": moves, "reservations": reservations, "reorders": reorders}


# ---------------------------------------------------------------- stock counts
class CountIn(BaseModel):
    warehouse_id: WarehouseId
    type: Literal["stocktake", "cycle"]
    bin_ids: List[str] = []
    name: str = ""


@api.post("/counts")
async def create_count(body: CountIn, user=Depends(roles("manager", "admin"))):
    ensure_wh_access(user, body.warehouse_id)
    filt = {"warehouse_id": body.warehouse_id}
    if body.type == "cycle":
        if not body.bin_ids:
            raise HTTPException(400, "Select at least one bin for a cycle count")
        filt["bin_id"] = {"$in": body.bin_ids}
    if body.type == "cycle":
        selected = set(body.bin_ids)
        valid = await db.bins.count_documents({"id": {"$in": list(selected)}, "warehouse_id": body.warehouse_id, "active": {"$ne": False}})
        if valid != len(selected):
            raise HTTPException(422, "Select active bins in this warehouse")
    rows = visible_stock(await db.stock.find(filt, NOPROJ).to_list(10000))
    prods = {p["id"]: p for p in await db.products.find({"archived": {"$ne": True}}, NOPROJ).to_list(5000)}
    bins = {b["id"]: b for b in await db.bins.find({"warehouse_id": body.warehouse_id}, NOPROJ).to_list(5000)}
    lines = [{"id": nid(), "product_id": r["product_id"], "sku": prods[r["product_id"]]["sku"], "name": prods[r["product_id"]]["name"],
              "bin_id": r["bin_id"], "bin_code": bins.get(r["bin_id"], {}).get("code"), "expected": r["qty"], "counted": None, "note": "", "found": False}
             for r in rows if r["product_id"] in prods]
    lines.sort(key=lambda x: (x["bin_code"] or "", x["sku"]))
    doc = {"id": nid(), "number": f"CC-{now().strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}", "type": body.type,
           "name": body.name or ("Full stocktake" if body.type == "stocktake" else "Cycle count"),
           "warehouse_id": body.warehouse_id, "bin_ids": list(dict.fromkeys(body.bin_ids)) if body.type == "cycle" else list(bins), "status": "open", "lines": lines, "created_by": user["name"],
           "created_at": iso(), "completed_at": None, "zoho_txn_id": None}
    await db.counts.insert_one(dict(doc))
    await audit(user, "count.create", "count", doc["id"], {"number": doc["number"], "type": body.type})
    return doc


@api.get("/counts")
async def list_counts(warehouse_id: Optional[str] = None, user=Depends(roles("manager", "admin"))):
    wh = scope_wh(user, warehouse_id)
    docs = await db.counts.find({"warehouse_id": wh} if wh else {}, {"_id": 0}).sort("created_at", -1).to_list(200)
    for d in docs:
        d["progress"] = sum(1 for ln in d["lines"] if ln["counted"] is not None)
        d["total"] = len(d["lines"])
        d["variances"] = sum(1 for ln in d["lines"] if ln["counted"] is not None and ln["counted"] != ln["expected"])
        d.pop("lines")
    return docs


@api.get("/counts/{cid}")
async def get_count(cid: str, user=Depends(roles("manager", "admin"))):
    c = await db.counts.find_one({"id": cid}, NOPROJ)
    if not c:
        raise HTTPException(404, "Count not found")
    ensure_wh_access(user, c["warehouse_id"])
    return c


class CountLineIn(BaseModel):
    line_id: str
    counted: int = Field(ge=0, le=1000000)
    note: Optional[str] = Field(default=None, max_length=2000)
    expected_counted: Optional[int] = None


@api.post("/counts/{cid}/lines")
async def record_count(cid: str, body: CountLineIn, user=Depends(roles("manager", "admin"))):
    c = await db.counts.find_one({"id": cid}, NOPROJ)
    if not c:
        raise HTTPException(404, "Count not found")
    ensure_wh_access(user, c["warehouse_id"])
    if not any(line["id"] == body.line_id for line in c["lines"]):
        raise HTTPException(404, "Line not found")
    match = {"id": cid, "status": "open", "lines.id": body.line_id}
    if "expected_counted" in body.model_fields_set:
        match["lines"] = {"$elemMatch": {"id": body.line_id, "counted": body.expected_counted}}
    at = iso()
    values = {"lines.$.counted": body.counted, "lines.$.counted_by": user["name"], "lines.$.counted_at": at}
    if body.note is not None:
        values["lines.$.note"] = body.note
    result = await db.counts.update_one(match, {"$set": values})
    if not result.matched_count:
        raise HTTPException(409, "Count changed or closed. Refresh before saving")
    return {"ok": True, "updated_at": at}


register_count_extra(api, db, roles, ensure_wh_access, audit, iso, nid)


@api.post("/counts/{cid}/complete")
async def complete_count(cid: str, user=Depends(roles("manager", "admin"))):
    c = await db.counts.find_one({"id": cid}, NOPROJ)
    if not c:
        raise HTTPException(404, "Count not found")
    ensure_wh_access(user, c["warehouse_id"])
    if any(ln["counted"] is None for ln in c["lines"]):
        raise HTTPException(400, "All lines must be counted before completing")
    locked = await db.counts.find_one_and_update({"id": cid, "status": "open"}, {"$set": {"status": "processing"}})
    if not locked:
        raise HTTPException(409, "Count already completed")
    c = locked
    if any(line["counted"] is None for line in c["lines"]):
        await db.counts.update_one({"id": cid, "status": "processing"}, {"$set": {"status": "open"}})
        raise HTTPException(409, "Save every line before completing the count")
    # variance against live stock at completion time
    adj = []
    for ln in c["lines"]:
        live = await db.stock.find_one({"product_id": ln["product_id"], "bin_id": ln["bin_id"]}, NOPROJ)
        delta = ln["counted"] - (live["qty"] if live else 0)
        if delta:
            adj.append({**ln, "delta": delta})
    txn = None
    try:
        if adj:
            res = await zoho_adjust(user, f"{c['type'].title()} {c['number']}", c["warehouse_id"],
                                    [{"product_id": a["product_id"], "sku": a["sku"], "delta": a["delta"]} for a in adj], {"type": "count", "id": cid})
            txn = res["txn_id"]
    except HTTPException:
        await db.counts.update_one({"id": cid}, {"$set": {"status": "open"}})
        raise
    for a in adj:
        held = await db.stock.find_one({"product_id": a["product_id"], "bin_id": a["bin_id"]})
        if held and held.get("transfer_reserved", 0):
            await db.counts.update_one({"id": cid}, {"$set": {"status": "open"}})
            raise HTTPException(409, "Release pending stock reservations before posting this count")
    for a in adj:
        try:
            await db.stock.update_one({"product_id": a["product_id"], "bin_id": a["bin_id"], "transfer_reserved": {"$in": [None, 0]}}, {"$set": {"qty": a["counted"]}, "$setOnInsert": {"id": nid(), "warehouse_id": c["warehouse_id"]}}, upsert=True)
        except DuplicateKeyError:
            await db.counts.update_one({"id": cid}, {"$set": {"status": "open"}})
            raise HTTPException(409, "Stock was reserved while posting the count. Refresh and review")
        p = await db.products.find_one({"id": a["product_id"], "archived": {"$ne": True}}, NOPROJ)
        await db.movements.insert_one({"id": nid(), "at": iso(), "type": "count_adjust", "warehouse_id": c["warehouse_id"], "bin_id": a["bin_id"],
                                       "bin_code": a["bin_code"], "product_id": a["product_id"], "sku": p["sku"], "product_name": p["name"],
                                       "delta": a["delta"], "ref": {"type": "count", "id": cid, "number": c["number"]}, "user_name": user["name"], "note": a.get("note", ""), "found": a.get("found", False)})
        await db.discrepancies.insert_one({"id": nid(), "at": iso(), "count_id": cid, "count_number": c["number"], "warehouse_id": c["warehouse_id"],
                                           "product_id": a["product_id"], "sku": a["sku"], "name": a["name"], "bin_code": a["bin_code"],
                                           "expected": a["counted"] - a["delta"], "counted": a["counted"], "variance": a["delta"], "by": user["name"], "note": a.get("note", ""), "found": a.get("found", False)})
    await db.counts.update_one({"id": cid}, {"$set": {"status": "completed", "completed_at": iso(), "zoho_txn_id": txn, "adjusted_lines": len(adj)}})
    await audit(user, "count.complete", "count", cid, {"number": c["number"], "adjusted": len(adj), "zoho_txn_id": txn})
    if adj:
        await notify(f"{c['number']} completed with {len(adj)} variance(s)", "Review the discrepancy report", kind="warning",
                     roles_=["manager", "admin"], warehouse_id=c["warehouse_id"], ref={"type": "count", "id": cid})
        await check_low_stock(c["warehouse_id"], [a["product_id"] for a in adj])
    return await db.counts.find_one({"id": cid}, NOPROJ)


# ---------------------------------------------------------------- reports
@api.get("/reports/low-stock")
async def report_low(warehouse_id: Optional[str] = None, user=Depends(current_user)):
    return await low_stock_list(scope_wh(user, warehouse_id))


@api.get("/reports/discrepancies")
async def report_disc(warehouse_id: Optional[str] = None, user=Depends(roles("manager", "admin"))):
    wh = scope_wh(user, warehouse_id)
    return await db.discrepancies.find({"warehouse_id": wh} if wh else {}, NOPROJ).sort("at", -1).to_list(500)


@api.get("/movements")
async def list_movements(warehouse_id: Optional[str] = None, product_id: Optional[str] = None, user=Depends(current_user)):
    wh = scope_wh(user, warehouse_id)
    filt = {**({"warehouse_id": wh} if wh else {}), **({"product_id": product_id} if product_id else {})}
    from domain.rig.consumable_correction import WAREHOUSE_HISTORY
    return await db.movements.find({**filt, **WAREHOUSE_HISTORY}, NOPROJ).sort("at", -1).to_list(300)


@api.get("/audit")
async def list_audit(user=Depends(roles("admin", "manager"))):
    return await db.audit_logs.find({}, NOPROJ).sort("at", -1).to_list(300)


@api.get("/dashboard")
async def dashboard(warehouse_id: Optional[str] = None, user=Depends(current_user)):
    wh = scope_wh(user, warehouse_id)
    whf = {"warehouse_id": wh} if wh else {}
    req_f = request_filter(user, wh)
    pending = await db.stock_requests.count_documents({**req_f, "status": "pending"})
    low = await low_stock_list(wh)
    out = await db.equipment.count_documents({**whf, "status": "checked_out", "archived": {"$ne": True}})
    avail = await db.equipment.count_documents({**whf, "status": "available", "archived": {"$ne": True}})
    overdue = await db.equipment_loans.count_documents({**whf, "status": "out", "due_at": {"$type": "string", "$ne": "", "$lt": iso()}})
    my_out = await db.equipment_loans.count_documents({"driller_id": user["id"], "status": "out"})
    open_counts = await db.counts.count_documents({**whf, "status": "open"}) if user["role"] not in FIELD_ROLES else 0
    from domain.rig.consumable_correction import WAREHOUSE_HISTORY
    recent = await db.movements.find({**whf, **WAREHOUSE_HISTORY}, NOPROJ).sort("at", -1).to_list(6)
    zs = await zoho_settings()
    ready_orders = await db.orders.find({**whf, "status": "ready"}, {"_id":0,"id":1,"order_number":1,"manifest_id":1,"customer_name":1,"rig_number":1,"warehouse_id":1,"dispatch_type":1}).sort("created_at",1).to_list(20) if user["role"] in (*REGIONAL_ROLES,"admin","administrator_2","general_manager") else []
    ready_order_count = await db.orders.count_documents({**whf,"status":"ready"}) if ready_orders else 0
    return {"ready_orders":ready_orders,"ready_order_count":ready_order_count,"pending_requests": pending, "low_stock_count": len(low), "low_stock": low[:5], "equipment_out": out,
            "equipment_available": avail, "equipment_overdue": overdue, "my_equipment_out": my_out, "open_counts": open_counts,
            "recent_movements": recent, "zoho_connected": bool(zs.get("connected")), "zoho_mode": "internal" if INTERNAL else "live" if zoho.is_live(zs) else "mock"}


# ---------------------------------------------------------------- notifications
def notif_filter(user):
    return {"$or": [{"user_id": user["id"]},
                    {"user_id": None, "roles": {"$in": list({user["role"], "manager"} if role_allowed(user["role"], ("manager",)) else {user["role"]})},
                     **({"warehouse_id": {"$in": [user["warehouse_id"], None]}} if user["role"] in STATE_ROLES else {})}]}


from notification_api import register_notification_routes

register_notification_routes(api, db, current_user, notif_filter)


# ---------------------------------------------------------------- equipment
@api.get("/equipment")
async def list_equipment(status: Optional[str] = None, warehouse_id: Optional[str] = None, user=Depends(current_user)):
    wh = scope_wh(user, warehouse_id)
    equipment_filter = {"archived": {"$ne": True}}
    if wh:
        equipment_filter["warehouse_id"] = wh
    eqs = await db.equipment.find(equipment_filter, NOPROJ).sort("code", 1).to_list(1000)
    loans = {ln["id"]: ln for ln in await db.equipment_loans.find({"status": "out"}, NOPROJ).to_list(1000)}
    from equipment_link_csv import latest_loans
    recent = await latest_loans(db, [e["id"] for e in eqs])
    out = []
    nowi = iso()
    for e in eqs:
        loan = loans.get(e.get("current_loan_id"))
        e["display_status"] = equipment_status(e, loan, nowi)
        e["current_loan"] = loan
        e["overdue"] = bool(loan and loan.get("status")=="out" and equipment_overdue(loan,nowi))
        if status == "available" and e["display_status"] != "Available":
            continue
        if status == "allocated" and e["display_status"] != "Allocated":
            continue
        if status == "attached" and not e.get("attached_to"):
            continue
        if status == "out" and e.get("status") != "checked_out":
            continue
        if status == "overdue" and not e["overdue"]:
            continue
        if status == "mine" and not (loan and loan["driller_id"] == user["id"]):
            continue
        e.update(compliance_indicator(e))
        e.update(kit_shortage(e, loan or recent.get(e["id"])))
        out.append(e)
    from equipment_attachment import show_parent_locations
    await show_parent_locations(db, out)
    return out


from equipment_reference import ReferencePhotoIn, reference_paths, validate_reference_photos, register_reference_photos

register_reference_photos(api, db, roles, ensure_wh_access, audit, iso)
from equipment_duplicate import register_equipment_duplicate
register_equipment_duplicate(api, db, roles, ensure_wh_access, JWT_SECRET)


class EquipmentIn(RegistryField):
    duplicate_source_id: str | None = Field(default=None, min_length=1, max_length=100)
    reference_photos: List[str] = Field(default_factory=list, max_length=12)

    @field_validator("reference_photos")
    @classmethod
    def valid_reference_photos(cls, values):
        return ReferencePhotoIn(paths=values).paths

    code: str = Field(default="", max_length=100)
    serial_number: Optional[str] = Field(default=None, max_length=100)
    name: str = Field(min_length=1, max_length=160)
    category: str = Field(default="", max_length=80)
    make_model: str = Field(default="", max_length=160)
    warehouse_id: WarehouseId
    home_bin_id: Optional[str] = None


from domain.asset_code import register_dictionary, check as check_asset_code
register_dictionary(api, db, roles)

@api.get("/equipment-code/generate")
async def suggest_equipment_code(stem: str = "", legion: str = "", name: str = Query(min_length=1, max_length=160), category: str = Query(default="", max_length=100), identifier: str = Query(default="", max_length=100), user=Depends(roles("admin", "manager"))):
    from equipment_identity import generate_equipment_code
    from fastapi.responses import JSONResponse
    return JSONResponse(await generate_equipment_code(db, name, category, identifier, stem, legion), headers={"Cache-Control": "no-store"})


@api.post("/equipment")
async def create_equipment(body: EquipmentIn, user=Depends(roles("admin", "manager"))):
    ensure_wh_access(user, body.warehouse_id)
    await validate_kit_links(db, body.kit_items, body.warehouse_id)
    if body.duplicate_source_id:
        source = await db.equipment.find_one({"id": body.duplicate_source_id, "archived": {"$ne": True}})
        if not source: raise HTTPException(422, "The source equipment no longer exists")
        ensure_wh_access(user, source["warehouse_id"])
    serial = resolve_serial(body.generate_serial, body.serial_number, body.serial_reference_token, user["id"], JWT_SECRET)
    if body.home_bin_id and not await db.bins.find_one({"id": body.home_bin_id, "warehouse_id": body.warehouse_id, "active": True}):
        raise HTTPException(400, "Storage bin must be active and in the equipment warehouse")
    try:
        from equipment_identity import generate_equipment_code
        if body.category and await db.equipment_options.find_one({"_id": "type:" + body.category.strip().casefold(), "deleted": True}):
            raise HTTPException(422, "This equipment type was removed. Select another type.")
        code = body.code.strip().upper() or (await generate_equipment_code(db, body.name, body.category, body.identifier, legion=body.legion_id))["code"]
        await check_asset_code(db,code,legion=body.legion_id)
        from domain.asset_code import confirm_legion
        confirm_legion(code,body.category,body.name,body.identifier)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    if not code or not body.name.strip():
        raise HTTPException(422, "Enter the Kit ID and equipment name")
    if await db.equipment.find_one({"code": code}):
        raise HTTPException(409, "Equipment ID already exists")
    await validate_reference_photos(db, body.reference_photos, user)
    can_issue = body.asset_status == "Active" and (body.track_service is False or body.maintenance_status in ("", "Fit for use", "Due for service - Fit for use"))
    doc = {"reference_photos": body.reference_photos, "photo_path": body.reference_photos[0] if body.reference_photos else None, **body.model_dump(include={"kit_contents", "nickname", "legion_id", "registration_number", "storage_location_text", "last_serviced", "asset_status", *COMPLIANCE_FIELD}), "id": nid(), "code": code, "name": body.name.strip(), "category": body.category, "equipment_type": body.category, "make_model": body.make_model, "warehouse_id": body.warehouse_id,
           "status": "available" if can_issue else "maintenance", "registry_status": "Available" if can_issue else "Needs inspection", "created_by": user["name"], "created_by_id": user["id"], "created_at": iso(), "notes": "", "current_loan_id": None, "home_bin_id": body.home_bin_id,
           "serial_number": (body.serial_number or "").strip() or None}
    names = body.nicknames if body.nicknames is not None else ([body.nickname] if body.nickname else [])
    doc.update(nicknames=names,nickname=names[0] if names else "")
    doc.update(equipment_profile({**doc, "track_registration": body.track_registration, "track_service": body.track_service}))
    if body.kit_items is not None:
        doc["kit_items"] = [item.record() for item in body.kit_items]
    if body.generate_serial:
        doc.update(serial_number=serial, serial_source="internal")
    doc["legion_id"] = code
    if body.duplicate_source_id:
        doc["duplicated_from_equipment_id"] = body.duplicate_source_id
    from equipment_events import registry_event
    doc["registry_events"]=[await registry_event(db,doc,"Registered",user,doc["created_at"],after={"code":code,"name":doc["name"],"warehouse_id":doc["warehouse_id"]},identity=doc["id"]+":registered")]
    try:
        from equipment_attachment import save_links
        await save_links(db, {}, doc, user, doc["created_at"],
                         lambda **options: db.equipment.insert_one(dict(doc), **options))
    except DuplicateKeyError:
        raise HTTPException(409, "Equipment ID already exists")
    await audit(user, "equipment.create", "equipment", doc["id"], {"code": code, **({"duplicated_from": body.duplicate_source_id} if body.duplicate_source_id else {})})
    return doc


@api.get("/equipment/{eid}")
async def get_equipment(eid: str, loan_id: Optional[str] = None, user=Depends(current_user)):
    e = await db.equipment.find_one({"id": eid}, NOPROJ)
    if not e:
        raise HTTPException(404, "Equipment not found")
    hist = await db.equipment_loans.find({"equipment_id": eid}, NOPROJ).sort("checkout_at", -1).to_list(200)
    ensure_wh_access(user, e["warehouse_id"])
    latest_loan = hist[0] if hist else None
    if loan_id:
        selected_loan = next((h for h in hist if h["id"] == loan_id), None) or await db.equipment_loans.find_one({"id": loan_id, "equipment_id": eid}, NOPROJ)
        if selected_loan:
            hist = [selected_loan, *(h for h in hist if h["id"] != loan_id)]
    loan = next((h for h in hist if h["id"] == e.get("current_loan_id")), None)
    location = await db.bins.find_one({"id": e.get("home_bin_id")}, NOPROJ) if e.get("home_bin_id") else None
    handovers = await EquipmentHandover(db).list(equipment_id=eid, warehouse=scope_wh(user, None), size=100)
    e["kit_choices"] = await equipment_group.choices(db, e, loan)
    result = {**e, **kit_shortage(e, loan or latest_loan), **equipment_profile(e), **compliance_indicator(e), "qr_payload": f"{PUBLIC_APP_URL}/equipment/{e['id']}" if PUBLIC_APP_URL else e["code"], "handovers": handovers["items"], "display_status": equipment_status(e, loan, iso()), "storage_location": (location or {}).get("code") or e.get("storage_location_text", ""), "current_loan": loan, "overdue": bool(loan and loan.get("status")=="out" and equipment_overdue(loan,iso())), "history": hist}
    from equipment_attachment import show_parent_locations
    await show_parent_locations(db, [result])
    return result


class EquipmentDetailsIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    serial_number: str = Field(default="", max_length=100)


@api.patch("/equipment/{eid}")
async def update_equipment_details(eid: str, body: EquipmentDetailsIn, user=Depends(roles("admin"))):
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "Equipment name is required")
    changes = {"name": name, "serial_number": body.serial_number.strip() or None}
    result = await db.equipment.update_one(
        {"id": eid, "archived": {"$ne": True}}, {"$set": changes},
    )
    if not result.matched_count:
        raise HTTPException(404, "Equipment not found")
    await audit(user, "equipment.update", "equipment", eid, {"fields": list(changes)})
    return changes


class EquipmentPhotoIn(BaseModel):
    path: str = Field(min_length=1, max_length=512)


@api.put("/equipment/{eid}/photo")
async def set_equipment_photo(eid: str, body: EquipmentPhotoIn, user=Depends(roles("admin", "manager"))):
    equipment = await db.equipment.find_one({"id": eid, "archived": {"$ne": True}}, NOPROJ)
    if not equipment:
        raise HTTPException(404, "Equipment not found")
    ensure_wh_access(user, equipment["warehouse_id"])
    if not await db.files.find_one({
        "storage_path": body.path, "owner_id": user["id"], "is_deleted": False,
        "content_type": {"$in": list(ALLOWED)},
    }):
        raise HTTPException(400, "Upload an image before attaching it")
    photo_filter = {"id": eid, "archived": {"$ne": True}}
    if user["role"] != "admin":
        photo_filter["photo_path"] = None
    result = await db.equipment.update_one(
        photo_filter,
        {"$set": {"photo_path": body.path, "reference_photos": [body.path, *[path for path in reference_paths(equipment)[1:] if path != body.path]]}},
    )
    if not result.matched_count:
        raise HTTPException(409, "Equipment already has a photo")
    await audit(user, "equipment.photo", "equipment", eid, {"code": equipment["code"]})
    return {"photo_path": body.path}


Condition = Literal["good", "fair", "damaged"]


SignatureCoordinate = Annotated[int, Field(strict=True, ge=0, le=1000)]
SignaturePoint = tuple[SignatureCoordinate, SignatureCoordinate]
SignatureStroke = Annotated[list[SignaturePoint], Field(min_length=1, max_length=256)]


from domain.conversion.route import register_conversion
register_conversion(api, db, roles, ensure_wh_access, iso)

from equipment_quick_checkout import register_quick_checkout
register_quick_checkout(api, db, roles, ensure_wh_access, iso)

import equipment_group
from equipment_checkout_stock import CheckoutStockField, EquipmentCheckoutStock

class CheckoutIn(CheckoutStockField):
    kit_equipment_ids: list[str] = Field(default_factory=list, max_length=100)
    contents_confirmed: bool = False
    kit_checklist: list[KitCheck] = Field(default_factory=list, max_length=100)
    collector_signature: list[SignatureStroke] = Field(min_length=1, max_length=32)
    driller_name: str = Field(min_length=1, max_length=160)
    rig_number: str = Field(min_length=1, max_length=80)
    condition: Condition
    notes: str = ""
    photos: List[str] = []
    due_days: int | None = Field(ge=1, le=90, default=7)
    handed_over_by: str = Field(default="", max_length=160)
    received_by: str = Field(default="", max_length=160)
    destination: str = Field(default="", max_length=1000)
    accessory_check: str = Field(default="Not checked", max_length=500)
    missing_items_damage: str = Field(default="Not checked", max_length=2000)


    @field_validator("collector_signature")
    @classmethod
    def validate_collector_signature(cls, strokes: list[SignatureStroke]) -> list[SignatureStroke]:
        if not any(point != stroke[0] for stroke in strokes for point in stroke):
            raise ValueError("Collector signature must contain a drawn stroke")
        return strokes


@api.post("/equipment/{eid}/checkout")
async def checkout(eid: str, body: CheckoutIn, user=Depends(current_user)):
    stock_service = EquipmentCheckoutStock(db, iso)
    if body.stock_takes:
        record = await db.equipment.find_one({"id": eid})
        if not record: raise HTTPException(404, "Equipment not found")
        ensure_wh_access(user, record["warehouse_id"])
        resumed = await stock_service.resume(body, user, eid)
        if resumed is not None: return resumed
    loan_id = nid()
    candidate = await db.equipment.find_one({"id": eid, "status": "available", "asset_status": {"$in": [None, "Active"]}, "archived": {"$ne": True}})
    if not candidate:
        raise HTTPException(409, "Equipment is not available")
    ensure_wh_access(user, candidate["warehouse_id"])
    from equipment_attachment import attached_ids
    if candidate.get("attached_to"):
        raise HTTPException(409, "Sign out through the parent equipment")
    if not attached_ids(candidate).issubset(body.kit_equipment_ids):
        raise HTTPException(409, "Include all current attachments. Refresh and review.")
    if not body.contents_confirmed:
        raise HTTPException(422, "Confirm the equipment contents checklist before signing out")
    accessory_summary, missing_note = check_contents([row for row in configured_contents(candidate) if isinstance(row,str) or not row.get("equipment_id")], body.kit_checklist, body.missing_items_damage)
    rn = await next_record_number(db, f"{loan_id}:Sign out", eid)
    e = candidate
    loan = {"id": loan_id, "equipment_id": eid, "equipment_code": e["code"], "equipment_name": e["name"], "warehouse_id": e["warehouse_id"],
            "driller_id": user["id"], "driller_name": body.driller_name, "rig_number": body.rig_number,
            "checkout_at": iso(), "due_at": (now() + timedelta(days=body.due_days)).isoformat() if body.due_days is not None else None, "indefinite": body.due_days is None,
            "checkout_condition": body.condition, "checkout_notes": body.notes, "checkout_photos": body.photos, "reference_photos_at_checkout": reference_paths(e),
            "return_at": None, "return_condition": None, "return_notes": None, "return_photos": [], "status": "out",
            "checked_out_by": user["name"], "collector_signature": body.collector_signature, "checkout_record_number": rn, "checkout_handed_over_by": body.handed_over_by or user["name"], "checkout_received_by": body.driller_name, "checkout_destination": body.destination, "checkout_contents_confirmed": True, "checkout_kit_checklist": [item.model_dump(exclude_none=True) for item in body.kit_checklist], "checkout_accessory_check": accessory_summary or "No separate kit contents", "checkout_missing_items_damage": missing_note}
    if body.kit_equipment_ids:
        return await equipment_group.group_checkout(db, body, user, candidate, loan,
            lambda database, session: EquipmentCheckoutStock(database, iso, session))
    if body.stock_takes:
        return await stock_service.save(body, user, candidate, loan)
    e = await db.equipment.find_one_and_update({"attached_to": None, "stock_operation_id": None, "id": eid, "kit_contents": candidate.get("kit_contents"), "kit_items": candidate.get("kit_items"), "status": "available", "asset_status": {"$in": [None, "Active"]}, "archived": {"$ne": True}},
                                               {"$set": {"status": "checked_out", "current_loan_id": loan_id}})
    if not e:
        raise HTTPException(409, "Equipment is not available")
    await db.equipment_loans.insert_one(dict(loan))
    await audit(user, "equipment.checkout", "equipment", eid, {"code": e["code"], "rig": body.rig_number})
    return loan


class ReturnIn(BaseModel):
    expected_loan_id: str | None = None
    kit_equipment_ids: list[str] = Field(default_factory=list, max_length=100)
    contents_confirmed: bool = False
    kit_checklist: list[KitCheck] = Field(default_factory=list, max_length=100)
    handed_over_by: str = Field(default="", max_length=160)
    received_by: str = Field(default="", max_length=160)
    destination: str = Field(default="", max_length=1000)
    accessory_check: str = Field(default="Not checked", max_length=500)
    missing_items_damage: str = Field(default="Not checked", max_length=2000)
    condition: Condition
    notes: str = ""
    photos: List[str] = []


@api.post("/equipment/{eid}/return")
async def return_equipment(eid: str, body: ReturnIn, user=Depends(current_user)):
    e = await db.equipment.find_one({"id": eid, "status": "checked_out"}, NOPROJ)
    if not e:
        raise HTTPException(409, "Equipment is not checked out")
    ensure_wh_access(user, e["warehouse_id"])
    if e.get("attached_to") and not e["attached_to"].get("removable"):
        raise HTTPException(409, "Return through the parent equipment")
    current = await db.equipment_loans.find_one({"id": e["current_loan_id"], "status": "out"}, NOPROJ)
    if not current:
        raise HTTPException(409, "Loan already closed")
    if not body.contents_confirmed:
        raise HTTPException(422, "Confirm the equipment contents checklist before returning")
    accessory_summary, missing_note = check_contents(return_contents(e, current), body.kit_checklist, body.missing_items_damage)
    missing = any(item.status == "missing" for item in body.kit_checklist)
    needs_inspection = body.condition == "damaged" or missing
    rn = await next_record_number(db, f"{e['current_loan_id']}:Return", eid)
    if body.expected_loan_id and current["id"] != body.expected_loan_id:
        raise HTTPException(409, "The current loan changed. Refresh before returning.")
    fields = {
        "status": "returned", "return_at": iso(), "return_condition": body.condition, "return_notes": body.notes,
        "return_photos": body.photos, "returned_by": user["name"], "return_record_number": rn, "return_handed_over_by": body.handed_over_by or "", "return_received_by": body.received_by or user["name"], "return_destination": body.destination, "return_contents_confirmed": True, "return_kit_checklist": [item.model_dump(exclude_none=True) for item in body.kit_checklist], "return_accessory_check": accessory_summary or "No separate kit contents", "return_missing_items_damage": missing_note}
    new_status = "maintenance" if needs_inspection or e.get("asset_status", "Active") != "Active" else "available"
    if e.get("attached_to"):
        if body.kit_equipment_ids or body.expected_loan_id != current["id"]:
            raise HTTPException(409, "Refresh to confirm the attachment return.")
        await equipment_group.return_attachment(db, user, e, current, fields, new_status)
    elif current.get("kit_loans"):
        if body.expected_loan_id != current["id"]:
            raise HTTPException(409, "Refresh to select equipment being returned.")
        await equipment_group.group_return(db, body, user, e, current, fields, new_status)
    else:
        if body.kit_equipment_ids:
            raise HTTPException(409, "No linked assets on this loan")
        loan = await db.equipment_loans.find_one_and_update({"id": current["id"], "status": "out", "kit_loans": current.get("kit_loans")}, {"$set": fields})
        if not loan:
            raise HTTPException(409, "Loan already closed")
        await db.equipment.update_one({"id": eid}, {"$set": {"status": new_status, "registry_status": "Needs inspection" if needs_inspection else "Available", "current_loan_id": None}})
        await audit(user, "equipment.return", "equipment", eid, {"code": e["code"], "condition": body.condition})
    if body.condition == "damaged":
        await notify(f"{e['code']} returned damaged", f"{e['name']} returned by {current['driller_name']}: {body.notes or 'no notes'}",
                     kind="error", roles_=["manager", "admin"], warehouse_id=e["warehouse_id"], ref={"type": "equipment", "id": eid})
    return await db.equipment_loans.find_one({"id": current["id"]}, NOPROJ)


@api.post("/equipment/{eid}/available")
async def mark_available(eid: str, user=Depends(roles("admin", "manager"))):
    candidate = await db.equipment.find_one({"id": eid}, NOPROJ)
    if not candidate:
        raise HTTPException(404, "Equipment not found")
    ensure_wh_access(user, candidate["warehouse_id"])
    e = await db.equipment.find_one_and_update({"id": eid, "status": "maintenance", "asset_status": {"$in": [None, "Active"]}}, {"$set": {"status": "available", "registry_status": "Available"}})
    if not e:
        raise HTTPException(409, "Equipment is not in maintenance")
    if e.get("loan_tracker"):
        await db.equipment.update_one({"id": eid, "status": "available", "current_loan_id": None}, {"$set": {"loan_tracker.tracker_status": "Available", "loan_tracker.current_holder": "", "loan_tracker.last_confirmed_at": iso()}})
    await audit(user, "equipment.available", "equipment", eid, {})
    return {"ok": True}


# ---------------------------------------------------------------- uploads
ALLOWED = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


@api.post("/upload")
async def upload(file: UploadFile = File(...), user=Depends(current_user)):
    ctype = file.content_type or "image/jpeg"
    if ctype not in ALLOWED:
        raise HTTPException(400, "Only JPEG, PNG or WEBP images are allowed")
    data = await file.read()
    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(400, "Image too large (max 8MB)")
    path = f"{APP_NAME}/uploads/{user['id']}/{uuid.uuid4()}.{ALLOWED[ctype]}"
    try:
        res = await run_in_threadpool(storage.put_object, path, data, ctype)
    except Exception as e:  # noqa: BLE001
        logger.error("upload failed: %s", e)
        raise HTTPException(424, "Photo upload failed, please retry")
    await db.files.insert_one({"id": nid(), "storage_path": res["path"], "owner_id": user["id"], "content_type": ctype,
                               "size": len(data), "created_at": iso(), "is_deleted": False})
    return {"path": res["path"]}


@api.get("/files/{path:path}")
async def get_file(path: str, user=Depends(current_user)):
    rec = await db.files.find_one({"storage_path": path, "is_deleted": False})
    if not rec:
        raise HTTPException(404, "File not found")
    data, ctype = await run_in_threadpool(storage.get_object, path)
    return Response(content=data, media_type=rec.get("content_type", ctype), headers={"Cache-Control": "private, max-age=86400"})


# ---------------------------------------------------------------- zoho settings
class ZohoSettingsIn(BaseModel):
    client_id: str = ""
    client_secret: str = ""
    organization_id: str = ""
    data_center: Literal["com", "com.au", "eu", "in"] = "com.au"
    redirect_uri: str = ""
    qld_warehouse_id: str = ""
    nsw_warehouse_id: str = ""
    adjustment_account_id: str = ""
    mode: Literal["mock", "live"] = "mock"
    auto_sync: bool = True


def mask(s: str):
    return (s[:4] + "\u2022" * 8) if s else ""


@api.get("/zoho/settings")
async def get_zoho(user=Depends(roles("admin"))):
    s = await zoho_settings()
    whs = {w["id"]: w for w in await db.warehouses.find({}, NOPROJ).to_list(10)}
    return {"client_id": s.get("client_id", ""), "client_secret_masked": mask(zoho.dec(s.get("client_secret", ""))),
            "organization_id": s.get("organization_id", ""), "data_center": s.get("data_center", "com.au"),
            "redirect_uri": s.get("redirect_uri", ""), "auto_sync": s.get("auto_sync", True),
            "adjustment_account_id": s.get("adjustment_account_id", ""), "selected_mode": s.get("mode", "mock"),
            "qld_warehouse_id": whs.get("QLD", {}).get("zoho_warehouse_id", ""), "nsw_warehouse_id": whs.get("NSW", {}).get("zoho_warehouse_id", ""),
            "connected": bool(s.get("refresh_token")) if s.get("mode") == "live" else bool(s.get("connected")),
            "connected_at": s.get("connected_at"), "has_refresh_token": bool(s.get("refresh_token")),
            "location_kind": s.get("location_kind", "location"), "last_import": s.get("last_import"),
            "organizations": s.get("organizations") or [],
            "mode": "live" if zoho.is_live(s) else "mock"}


@api.put("/zoho/settings")
async def save_zoho(body: ZohoSettingsIn, user=Depends(roles("admin"))):
    data = body.model_dump()
    upd = {k: v.strip() if isinstance(v, str) else v for k, v in data.items() if k not in ("qld_warehouse_id", "nsw_warehouse_id", "client_secret")}
    if body.client_secret.strip():
        upd["client_secret"] = zoho.enc(body.client_secret.strip())
    if not upd.get("organization_id"):
        upd.pop("organization_id", None)  # never wipe an auto-detected org with a blank field
    await db.zoho_settings.update_one({"id": "default"}, {"$set": upd, "$setOnInsert": {"id": "default"}}, upsert=True)
    await db.warehouses.update_one({"id": "QLD"}, {"$set": {"zoho_warehouse_id": body.qld_warehouse_id.strip()}})
    await db.warehouses.update_one({"id": "NSW"}, {"$set": {"zoho_warehouse_id": body.nsw_warehouse_id.strip()}})
    await audit(user, "zoho.settings", "zoho", "default", {"org": body.organization_id, "dc": body.data_center, "mode": body.mode})
    return await get_zoho(user)


@api.post("/zoho/connect")
async def connect_zoho(user=Depends(roles("admin"))):
    s = await zoho_settings()
    if s.get("mode") == "live":
        missing = [k for k in ("client_id", "client_secret", "redirect_uri") if not s.get(k)]
        if missing:
            raise HTTPException(400, f"Save these first: {', '.join(missing)}")
        state = uuid.uuid4().hex
        await db.zoho_settings.update_one({"id": "default"}, {"$set": {"oauth_state": state, "oauth_state_at": iso()}})
        await audit(user, "zoho.connect_start", "zoho", "default", {})
        return {"auth_url": zoho.auth_url(s, state), "mode": "live"}
    await db.zoho_settings.update_one({"id": "default"}, {"$set": {"connected": True, "connected_at": iso()}, "$setOnInsert": {"id": "default"}}, upsert=True)
    await audit(user, "zoho.connect", "zoho", "default", {"mode": "mock"})
    return {"auth_url": None, "mode": "mock", "connected": True}


def _page(title, msg, ok=True):
    color = "#00A651" if ok else "#D32F2F"
    return HTMLResponse(f"<html><head><meta name='viewport' content='width=device-width,initial-scale=1'/></head>"
                        f"<body style='font-family:Arial;background:#121212;color:#F2F2F2;padding:32px;text-align:center'>"
                        f"<h1 style='color:{color}'>{title}</h1><p style='font-size:18px'>{msg}</p>"
                        f"<p>You can close this window and return to DrillStock Pro.</p></body></html>", status_code=200 if ok else 400)


@api.get("/zoho/callback")
async def zoho_callback(code: str = "", state: str = "", error: str = "",
                        accounts_server: str = Query("", alias="accounts-server"), location: str = ""):
    s = await zoho_settings()
    if error:
        return _page("Zoho connection cancelled", error, ok=False)
    if not state or state != s.get("oauth_state"):
        return _page("Connection failed", "Invalid or expired request. Tap Connect again in the app.", ok=False)
    allowed = {u[0] for u in zoho.DCS.values()}
    try:
        tok = await run_in_threadpool(zoho.exchange_code, s, code, accounts_server if accounts_server in allowed else "")
    except zoho.ZohoError as e:
        return _page("Connection failed", str(e), ok=False)
    upd = {"refresh_token": zoho.enc(tok["refresh_token"]), "connected": True, "connected_at": iso(), "oauth_state": None}
    dc = {"au": "com.au", "us": "com", "eu": "eu", "in": "in"}.get(location.lower())
    if dc:
        upd["data_center"] = dc  # Zoho tells us the account's real data center
    await db.zoho_settings.update_one({"id": "default"}, {"$set": upd})
    s = await zoho_settings()
    msg = "Next: map your QLD and NSW locations, then import items."
    try:
        orgs = await run_in_threadpool(zoho.list_organizations, s)
        await db.zoho_settings.update_one({"id": "default"}, {"$set": {"organizations": orgs}})
        if not s.get("organization_id") and len(orgs) > 1:
            # prefer the org that actually has multiple locations / items
            best = None
            for o in orgs:
                try:
                    _, locs = await run_in_threadpool(zoho.list_locations, {**s, "organization_id": o["id"]})
                    if best is None or len(locs) > best[1]:
                        best = (o, len(locs))
                except zoho.ZohoError:
                    continue
            if best and best[1] > 1:
                orgs = [best[0]]
        if not s.get("organization_id") and len(orgs) == 1:
            await db.zoho_settings.update_one({"id": "default"}, {"$set": {"organization_id": orgs[0]["id"]}})
            msg = f"Organization “{orgs[0]['name']}” selected. " + msg
        elif not s.get("organization_id") and len(orgs) > 1:
            msg = "Pick your organization in the app, then map locations and import items."
        s = await zoho_settings()
        if s.get("organization_id"):
            kind, _ = await run_in_threadpool(zoho.list_locations, s)
            await db.zoho_settings.update_one({"id": "default"}, {"$set": {"location_kind": kind}})
    except zoho.ZohoError as e:
        logger.warning("post-connect probe failed: %s", e)
    return _page("Zoho connected", msg)


@api.post("/zoho/disconnect")
async def disconnect_zoho(user=Depends(roles("admin"))):
    await db.zoho_settings.update_one({"id": "default"}, {"$set": {"connected": False, "refresh_token": None}})
    await audit(user, "zoho.disconnect", "zoho", "default", {})
    return {"ok": True}


async def live_settings():
    s = await zoho_settings()
    if not zoho.is_live(s):
        raise HTTPException(400, "Switch to Live mode and connect Zoho first")
    return s


@api.get("/zoho/locations")
async def zoho_locations(user=Depends(roles("admin"))):
    s = await live_settings()
    if not s.get("organization_id"):
        orgs = s.get("organizations") or []
        raise HTTPException(400, "Pick your Zoho organization first (Organization field), then Save settings"
                            + (f": {', '.join(o['name'] + ' ' + o['id'] for o in orgs)}" if orgs else ""))
    try:
        kind, locs = await run_in_threadpool(zoho.list_locations, s)
    except zoho.ZohoError as e:
        raise HTTPException(424, str(e))
    await db.zoho_settings.update_one({"id": "default"}, {"$set": {"location_kind": kind}})
    return {"kind": kind, "locations": locs}


class ImportIn(BaseModel):
    sync_stock: bool = True


async def unassigned_bin(wh):
    code = f"{wh}-UNASSIGNED"
    b = await db.bins.find_one({"code": code}, NOPROJ)
    if not b:
        b = {"id": nid(), "code": code, "warehouse_id": wh, "zone": "Unassigned", "name": "UNASSIGNED",
             "description": "Stock imported from Zoho awaiting put-away", "active": True}
        await db.bins.insert_one(dict(b))
    elif not b.get("active"):
        await db.bins.update_one({"id": b["id"]}, {"$set": {"active": True}})
    return b


@api.post("/zoho/import")
async def zoho_import(body: ImportIn, user=Depends(roles("admin"))):
    """Match Zoho items to app products by SKU (create missing) and align warehouse stock to Zoho."""
    s = await live_settings()
    kind = s.get("location_kind", "location")
    whs = [w for w in await db.warehouses.find({}, NOPROJ).to_list(10) if w.get("zoho_warehouse_id")]
    if not whs:
        raise HTTPException(400, "Map QLD/NSW to Zoho locations first")
    stats = {"created": 0, "updated": 0, "skipped_no_sku": 0, "stock_adjusted": 0, "warehouses": [w["id"] for w in whs]}
    seen = set()
    for w in whs:
        try:
            items = await run_in_threadpool(zoho.list_items, s, w["zoho_warehouse_id"], kind)
        except zoho.ZohoError as e:
            raise HTTPException(424, f"{w['id']}: {e}")
        for it in items:
            if it.get("product_type") == "service" or it.get("item_type") == "sales" or it.get("status") == "inactive":
                continue
            sku = (it.get("sku") or "").strip().upper()
            if not sku:
                stats["skipped_no_sku"] += 1
                continue
            p = await db.products.find_one({"sku": sku}, NOPROJ)
            fields = {"zoho_item_id": str(it["item_id"]), "name": it.get("name") or sku}
            if it.get("description"):
                fields["description"] = it["description"]
            if it.get("unit"):
                fields["unit"] = it["unit"]
            if it.get("reorder_level") not in (None, ""):
                fields["reorder_level"] = int(float(it["reorder_level"]))
            if p:
                if sku not in seen:
                    await db.products.update_one({"id": p["id"]}, {"$set": fields})
                    stats["updated"] += 1
            else:
                p = {"id": nid(), "sku": sku, "description": "", "unit": "ea", "reorder_level": 0, **fields}
                await db.products.insert_one(dict(p))
                stats["created"] += 1
            seen.add(sku)
            if not body.sync_stock:
                continue
            target = int(round(zoho.item_qty(it, w["zoho_warehouse_id"])))
            rows = await db.stock.find({"product_id": p["id"], "warehouse_id": w["id"]}, NOPROJ).sort("qty", -1).to_list(100)
            delta = target - sum(r["qty"] for r in rows)
            if delta == 0:
                continue
            ref = {"type": "zoho_import", "id": "import"}
            if delta > 0:
                b = await unassigned_bin(w["id"])
                await apply_stock(w["id"], b["id"], p["id"], delta, mtype="zoho_sync", ref=ref, user=user, note="Zoho import")
            else:
                need = -delta
                # take from UNASSIGNED first, then largest bins
                ua = await db.bins.find_one({"code": f"{w['id']}-UNASSIGNED"}, NOPROJ)
                rows.sort(key=lambda r: (r["bin_id"] != (ua or {}).get("id"), -r["qty"]))
                for r in rows:
                    if need <= 0:
                        break
                    take = min(need, r["qty"])
                    if take > 0:
                        await apply_stock(w["id"], r["bin_id"], p["id"], -take, mtype="zoho_sync", ref=ref, user=user, note="Zoho import")
                        need -= take
            stats["stock_adjusted"] += 1
    await db.zoho_settings.update_one({"id": "default"}, {"$set": {"last_import": {"at": iso(), **stats}}})
    await audit(user, "zoho.import", "zoho", "default", stats)
    return stats


@api.get("/zoho/sync-log")
async def zoho_log(user=Depends(roles("admin"))):
    return await db.zoho_sync_log.find({}, NOPROJ).sort("at", -1).to_list(100)


@api.get("/")
async def root():
    return {"app": "DrillStock Pro", "ok": True}


@api.get("/health/live")
async def health_live():
    return {"ok": True}


@api.get("/health/ready")
async def health_ready():
    await db.command("ping")
    return {"ok": True, "database": "ready", "catalogue_reset_guard": 1}


@api.get("/maintenance-target")
async def maintenance_target():
    host = urlparse(os.environ["MONGO_URL"]).hostname
    return {"fingerprint": hashlib.sha256(f"{host}/{os.environ['DB_NAME']}".encode()).hexdigest()}


@app.get("/join", response_class=HTMLResponse, include_in_schema=False)
async def join_form():
    return HTMLResponse((ROOT_DIR / "join.html").read_text(), headers={"Cache-Control": "no-store"})


@app.post("/join", response_class=HTMLResponse, include_in_schema=False)
async def submit_join_request(request: Request):
    if request.headers.get("content-type", "").split(";")[0] != "application/x-www-form-urlencoded":
        raise HTTPException(415, "Submit using the join form")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 4096:
            raise HTTPException(413, "Request is too large")
        data.extend(chunk)
    try:
        fields = parse_qs(data.decode("utf-8"), max_num_fields=8)
    except (UnicodeError, ValueError):
        raise HTTPException(400, "Invalid form")
    name = fields.get("name", [""])[0].strip()
    email = fields.get("email", [""])[0].strip().lower()
    warehouse = fields.get("warehouse", [""])[0]
    if not (1 <= len(name) <= 100 and len(email) <= 254 and
            re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) and warehouse in WAREHOUSE_IDS):
        raise HTTPException(422, "Enter a name, valid work email and home warehouse")
    if not fields.get("website") and not await db.users.find_one({"email": email}, {"_id": 1}):
        try:
            await db.join_requests.update_one({"_id": email}, {"$setOnInsert": {
                "id": nid(), "name": name, "email": email, "warehouse_id": warehouse, "created_at": iso(),
            }}, upsert=True)
        except DuplicateKeyError:
            pass
    return HTMLResponse(
        '<!doctype html><html lang="en-AU"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<title>Request received | SIS Companion</title>'
        '<body style="background:#1c2228;color:#f2f2f2;font:16px system-ui;padding:24px">'
        '<main><h1>Request received</h1><p>Contact your SIS administrator for next steps.</p></main></body></html>',
        headers={"Cache-Control": "no-store"},
    )


register_account_routes(api, db, current_user, roles, public_user, audit, make_token, iso, nid)
register_microsoft_routes(api, db, current_user, public_user, make_token, audit, iso)
register_order_routes(api, db, roles, scope_wh, ensure_wh_access, audit, iso)
register_warehouse_layout(api, db, current_user, roles, ensure_wh_access, audit, iso, nid)
register_inventory_routes(api, db, current_user, roles, scope_wh, ensure_wh_access, audit, iso, nid)
register_equipment_registry(api, db, current_user, roles, audit, iso, nid, JWT_SECRET)
register_equipment_record(api, db, roles, scope_wh, iso, current_user)
register_equipment_csv(api, db, roles, scope_wh, audit, iso, nid)
register_equipment_link_csv(api, db, roles, scope_wh, audit, iso)
register_delete_routes(api, db, roles, audit, iso)
register_feature_setting(api, db, current_user, roles, audit, iso)
register_directory(api, db, current_user, roles, audit, iso, ensure_wh_access)
register_allocation(api, db, roles, ensure_wh_access, audit, iso)
register_storage(api, db, current_user, roles, ensure_wh_access, audit, iso)
register_rig_content(api, db, current_user, roles, ensure_wh_access, audit, iso)
from domain.tool.route import register_tools
register_tools(api, db, current_user, roles, ensure_wh_access, iso)
register_preset(api, db, current_user, roles, audit, iso)

@app.middleware("http")
async def integration_guard(request: Request, call_next):
    disabled = await feature_response(db, request, current_user)
    if disabled is not None:
        return disabled
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.url.path != "/api/auth/login":
        if await db.system_settings.find_one({"_id": "catalogue_reset", "active": True}):
            return Response('{"detail":"Catalogue maintenance is in progress. Please retry later."}', status_code=503, media_type="application/json", headers={"Retry-After": "60"})
    if INTERNAL and request.url.path.startswith("/api/zoho"):
        return Response('{"detail":"Zoho is disabled while INVENTORY_PROVIDER=internal"}', status_code=409, media_type="application/json")
    return await call_next(request)


register_catalogue_admin(api, db, roles, audit, iso)
app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=False, allow_origins=CORS_ORIGINS,
                   allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                   allow_headers=["Authorization", "Content-Type"])


@app.on_event("startup")
async def startup():
    await db.label_links.create_index("token", unique=True)
    await db.orders.create_index("id", unique=True)
    await db.orders.create_index("request_key", unique=True)
    await db.orders.create_index("manifest_id", unique=True, sparse=True)
    await db.orders.create_index([("warehouse_id", 1), ("status", 1), ("created_at", -1)])
    await db.equipment_handovers.create_index("id", unique=True)
    await db.equipment_handovers.create_index("record_number", unique=True)
    await db.equipment_handovers.create_index([("warehouse_id", 1), ("equipment_id", 1), ("event_time", -1)])
    await db.equipment_record_numbers.create_index("event_id", unique=True)
    await db.inventory_conversions.create_index("id", unique=True)
    await db.inventory_conversions.create_index([("source_kind",1),("source_id",1),("at",-1)])
    await db.inventory_conversions.create_index([("targets.kind",1),("targets.id",1),("at",-1)])
    await db.tools.create_index("code", unique=True)
    await db.allocation_reports.create_index("generated_at")
    await db.equipment.create_index("code", unique=True)
    await db.equipment.create_index([("warehouse_id", 1), ("code", 1)])
    await db.equipment.create_index("home_bin_id")
    await db.equipment_loans.create_index([("equipment_id", 1), ("checkout_at", -1)])
    await db.equipment_loans.create_index([("warehouse_id", 1), ("status", 1), ("due_at", 1)])
    await db.pallet_allocations.create_index([("bin_id", 1), ("status", 1)])
    await db.products.create_index("sku", unique=True)
    await db.products.create_index([("variant_group_id", 1), ("variant_value_key", 1)], unique=True, name="product_variant_value", partialFilterExpression={"archived": False, "variant_group_id": {"$type": "string"}, "variant_value_key": {"$type": "string"}})
    await db.products.create_index("creation_ref", unique=True, sparse=True)
    await db.users.create_index("rig_id")
    await db.operational_presets.create_index("name_key", unique=True)
    await db.rig_pickups.create_index("id", unique=True)
    await db.rig_pickups.create_index([("rig_id",1),("created_at",-1)])
    await db.rig_contents.create_index("id", unique=True)
    await db.rig_contents.create_index([("rig_id",1),("name",1)])
    await db.pallet_allocations.create_index("id", unique=True)
    await db.pallet_allocations.create_index([("rig_id", 1), ("updated_at", -1)])
    for collection in (db.trips, db.stock_requests, db.equipment_loans, db.movements):
        await collection.create_index([("warehouse_id", 1), ("rig_number", 1)])
    await db.users.create_index("email", unique=True)
    await db.users.create_index("microsoft_key", unique=True, sparse=True)
    await db.microsoft_challenges.create_index("expires_at", expireAfterSeconds=0)
    await db.movements.create_index("id", unique=True)
    await db.audit_logs.create_index("id", unique=True)
    await db.stock_requests.create_index("client_ref", unique=True)
    await db.receipts.create_index("client_ref", unique=True)
    await db.movements.create_index([("type", 1), ("warehouse_id", 1), ("at", 1)])
    await db.stock_requests.create_index([("status", 1), ("warehouse_id", 1), ("decided_at", 1)])
    await db.stock.create_index([("product_id", 1), ("bin_id", 1)], unique=True)
    await resume_stock_transfers()
    await warehouse_transfer_service.resume()
    if os.environ.get("SEED_DEMO_DATA", "false").lower() == "true":
        if APP_ENV != "development":
            raise RuntimeError("SEED_DEMO_DATA can only be enabled in development")
        await seed_mod.seed(db)
    await db.warehouses.create_index("id", unique=True)
    await initialize_warehouses(db)
    await run_in_threadpool(storage.init_storage)
    logger.info("object storage ready")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
