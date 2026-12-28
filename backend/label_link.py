"""Permanent QR aliases. The destination is always a local record, never a URL."""
import re
import secrets

from fastapi import HTTPException
from pymongo.errors import BulkWriteError

TOKEN = re.compile(r"[A-Za-z0-9_-]{8}")
COLLECTIONS = {"equipment": "equipment", "product": "products", "tool": "tools", "bin": "bins"}


async def links(db, origin, kind, ids):
    """Issue once per immutable ID, including concurrent reprints and bulk jobs."""
    if kind not in COLLECTIONS:
        raise ValueError("Unsupported label type")
    keys = {f"{kind}:{identity}": identity for identity in ids}
    result = {}
    pending = keys.copy()
    for attempt in range(4):
        if not pending:
            return result
        existing = await db.label_links.find({"_id": {"$in": list(pending)}}).to_list(None)
        for row in existing:
            result[pending.pop(row["_id"])] = f"{origin}/q/{row['token']}"
        if not pending:
            return result
        if attempt == 3:
            break
        new = [{"_id": key, "kind": kind, "record_id": identity, "token": secrets.token_urlsafe(6)}
               for key, identity in pending.items()]
        try:
            await db.label_links.insert_many(new, ordered=False)
        except BulkWriteError as exc:
            errors = exc.details.get("writeErrors", [])
            if not errors or exc.details.get("writeConcernErrors") or any(e["code"] != 11000 for e in errors):
                raise
            # Duplicate target or token. Read concurrent winners and retry only missing IDs.
            continue
        result.update({row["record_id"]: f"{origin}/q/{row['token']}" for row in new})
        return result
    raise HTTPException(503, "Could not create a permanent label. Please retry.")


async def target(db, kind, identity, user, ensure_wh_access, resolve_bin_id):
    if kind == "bin":
        item = await resolve_bin_id(identity)
        if item and not item.get("active"):
            item = None
    elif kind in COLLECTIONS:
        item = await db[COLLECTIONS[kind]].find_one(
            {"id": identity, "archived": {"$ne": True}},
            {"id": 1, "code": 1, "sku": 1, "warehouse_id": 1},
        )
    else:
        item = None
    if not item:
        raise HTTPException(404, "This label is no longer available.")
    if kind in ("bin", "equipment"):
        ensure_wh_access(user, item["warehouse_id"])
    return {"type": kind, "id": item["id"], "code": item["sku" if kind == "product" else "code"]}


async def resolve(db, token, user, ensure_wh_access, resolve_bin_id):
    row = await db.label_links.find_one({"token": token}) if TOKEN.fullmatch(token) else None
    if not row:
        raise HTTPException(404, "Unknown QR label.")
    return await target(db, row["kind"], row["record_id"], user, ensure_wh_access, resolve_bin_id)
