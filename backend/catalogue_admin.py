"""Admin review of archived catalogue records and user access exceptions."""
from typing import Literal

from fastapi import Depends, HTTPException
from pydantic import BaseModel
from pymongo.errors import DuplicateKeyError


class Policy(BaseModel):
    name: str = ""
    denied: list[str]


class Restore(BaseModel):
    deleted_at: str
    confirm: Literal[True]


CATALOGUES = {"product": "products", "equipment": "equipment", "tool": "tools", "kit": "rig_kits", "bin": "bins"}


def enforce_policy(request, user):
    denied = user.get("access_policy", {}).get("denied", [])
    if denied and user["role"] != "admin" and request.scope.get("route"):
        key = f"{request.method} {request.scope['route'].path}"
        if key in denied:
            raise HTTPException(403, "This action is restricted by your access policy")


def register_catalogue_admin(api, db, roles, audit, iso):
    admin = Depends(roles("admin"))

    def authenticated(dependency):
        return getattr(dependency.call, "__name__", "") == "current_user" or any(
            authenticated(child) for child in dependency.dependencies
        )

    def actions():
        return {f"{method} {route.path}": route.name.replace("_", " ").capitalize()
                for route in api.routes for method in route.methods
                if authenticated(route.dependant) and method in {"GET", "POST", "PUT", "PATCH", "DELETE"}
                and not route.path.startswith(("/api/auth", "/api/admin/", "/api/health", "/api/users"))}

    @api.get("/admin/access")
    async def access(user=admin):
        members = await db.users.find({"role": {"$ne": "admin"}}, {
            "_id": 0, "id": 1, "name": 1, "email": 1, "role": 1, "access_policy": 1
        }).sort("name", 1).to_list(None)
        return {"members": members, "actions": actions()}

    @api.put("/admin/access/{uid}")
    async def set_access(uid: str, body: Policy, user=admin):
        if set(body.denied).difference(actions()):
            raise HTTPException(422, "Refresh the action list before saving")
        policy = {"name": body.name.strip()[:80], "denied": sorted(set(body.denied))}
        previous = await db.users.find_one_and_update(
            {"id": uid, "role": {"$ne": "admin"}}, {"$set": {"access_policy": policy, "updated_at": iso()}},
            projection={"access_policy": 1})
        if previous is None:
            raise HTTPException(404, "Choose a non-administrator account")
        await audit(user, "access.change", "user", uid, {"before": previous.get("access_policy"), "after": policy})
        return policy

    @api.get("/admin/archive")
    async def archive(user=admin):
        rows = []
        for kind, collection in CATALOGUES.items():
            scope = {"active": False, "archived_at": {"$exists": True}} if kind == "bin" else {"archived": True}
            async for item in db[collection].find(scope, {
                "_id": 0, "id": 1, "name": 1, "code": 1, "sku": 1, "deleted_at": 1,
                "replacement_sku": 1, "original_sku": 1, "archived_at": 1, "warehouse_id": 1, "converted_at": 1, "created_at": 1, "updated_at": 1
            }):
                if kind == "bin":
                    item["deleted_at"] = item.get("archived_at")
                    item["name"] = item.get("name") or item.get("warehouse_id") or "Bin"
                if item.get("replacement_sku"):
                    item["sku"] = item.get("original_sku") or item["replacement_sku"]
                rows.append({**item, "kind": kind})
        return sorted(rows, key=lambda r: r.get("deleted_at") or r.get("converted_at") or "", reverse=True)

    @api.post("/admin/archive/{kind}/{identifier}")
    async def restore(kind: Literal["product", "equipment", "tool", "kit", "bin"], identifier: str, body: Restore, user=admin):
        collection = db[CATALOGUES[kind]]
        query = {"id": identifier, "archived": True, "deleted_at": body.deleted_at, "converted_at": None}
        if kind == "bin":
            query = {"id": identifier, "active": False, "archived_at": body.deleted_at}
        item = await collection.find_one(query)
        if not item or not body.deleted_at or item.get("replacement_sku"):
            raise HTTPException(409, "This record cannot be restored. Refresh the archive.")
        key = "sku" if kind == "product" else "code"
        conflicts = [{k: item[k]} for k in (key, "serial_number", "legion_id", "catalogue_key") if item.get(k)]
        if kind == "bin":
            conflicts = []
            if await collection.find_one({"active": True, "warehouse_id": item["warehouse_id"], "code": item["code"]}):
                raise HTTPException(409, "This warehouse already uses this bin code")
        if kind == "kit":
            for line in item.get("items", []):
                if not await db.products.find_one({"id": line["product_id"], "archived": {"$ne": True}}):
                    raise HTTPException(409, "Restore the kit’s products first")
        if conflicts and await collection.find_one({"archived": {"$ne": True}, "$or": conflicts}):
            raise HTTPException(409, "An active entry already uses this identifier")
        flags = {"active": True} if kind == "bin" else {"archived": False}
        clear = ["archived_at", "archived_by", "archive_reason"] if kind == "bin" else ["deleted_at", "deleted_by"]
        try:
            result = await collection.update_one(query, {"$set": {**flags, "updated_at": iso()},
                                                          "$unset": dict.fromkeys(clear, "")})
        except DuplicateKeyError:
            raise HTTPException(409, "An active entry already uses this identifier")
        if not result.modified_count:
            raise HTTPException(409, "The archive changed. Refresh before restoring.")
        await audit(user, kind + ".restore", kind, identifier, {"deleted_at": body.deleted_at})
        return {"ok": True}
