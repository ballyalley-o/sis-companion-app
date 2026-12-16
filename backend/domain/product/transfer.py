from domain.product.empty_allocation import empty_source_allocation
from warehouse import WarehouseId
"""Retry-safe internal stock transfers for standalone MongoDB and Atlas."""
import hashlib
import logging
from pymongo.errors import DuplicateKeyError
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from typing import Literal
from inventory_mode import INTERNAL
from domain.transfer.stock import available_filter

class TransferIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    source_warehouse: WarehouseId
    source_bin: str
    destination_warehouse: WarehouseId
    destination_bin: str
    quantity: int = Field(ge=1, le=100000000)
    expected_quantity: int = Field(ge=0)
    reason: str = Field(min_length=3, max_length=500)
    client_ref: str = Field(min_length=8, max_length=100)


def register_transfer(api, db, roles, ensure_wh_access, iso, nid, reserved_qty):
    @api.post("/products/{pid}/transfer")
    async def transfer(pid: str, body: TransferIn, user=Depends(roles("manager", "admin"))):
        if not INTERNAL:
            raise HTTPException(409, "Stock transfers require internal inventory mode")
        for warehouse in (body.source_warehouse, body.destination_warehouse):
            ensure_wh_access(user, warehouse)
        if body.source_warehouse == body.destination_warehouse and body.source_bin == body.destination_bin:
            raise HTTPException(422, "Choose a different destination bin")
        key = hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
        request = {"product_id": pid, **body.model_dump(exclude={"client_ref"})}
        operation = await db.stock_transfers.find_one({"_id": key})
        if operation and operation["request"] != request:
            raise HTTPException(409, "This transfer reference belongs to different details")
        if not operation and body.source_warehouse != body.destination_warehouse:
            raise HTTPException(409, "Use the warehouse transfer workflow with dispatch and receipt")
        if not operation:
            product = await db.products.find_one({"id": pid, "archived": {"$ne": True}})
            source = await db.bins.find_one({"id": body.source_bin, "warehouse_id": body.source_warehouse, "active": True})
            destination = await db.bins.find_one({"id": body.destination_bin, "warehouse_id": body.destination_warehouse, "active": True})
            if not product or not source or not destination:
                raise HTTPException(422, "Choose an active product and valid bins in their respective warehouses")
            if body.source_warehouse != body.destination_warehouse:
                rows = await db.stock.find({"product_id": pid, "warehouse_id": body.source_warehouse, "removed": {"$ne": True}}).to_list(10000)
                available = sum(row.get("qty", 0) for row in rows) - await reserved_qty(pid, body.source_warehouse)
                if body.quantity > available:
                    if await db.stock_transfers.find_one({"_id": key}):
                        return await transfer(pid, body, user)
                    raise HTTPException(409, "Not enough unreserved stock to transfer out of this warehouse")
            balance = await db.stock.find_one({"product_id": pid, "bin_id": body.source_bin, "warehouse_id": body.source_warehouse, "removed": {"$ne": True}})
            if not balance or balance["qty"] != body.expected_quantity or balance["qty"] < body.quantity:
                if await db.stock_transfers.find_one({"_id": key}):
                    return await transfer(pid, body, user)
                raise HTTPException(409, "Stock changed or quantity is insufficient. Refresh the source bin")
            operation = {"client_ref": body.client_ref, "actor": {field: user.get(field) for field in ("id", "name", "role", "warehouse_id")}, "_id": key, "id": key, "request": request, "at": iso(), "status": "pending", "sku": product["sku"], "product_name": product["name"], "source_code": source["code"], "destination_code": destination["code"], "user_name": user["name"]}
            try:
                await db.stock_transfers.update_one({"_id": key}, {"$setOnInsert": operation}, upsert=True)
            except DuplicateKeyError:
                pass
            operation = await db.stock_transfers.find_one({"_id": key})
            if operation["request"] != request:
                raise HTTPException(409, "Transfer details changed; refresh before retrying")
        if operation["status"] == "rejected":
            raise HTTPException(409, "Source balance changed. Refresh and start a new transfer")
        if operation["status"] == "completed":
            return {"ok": True, "id": key, "status": "completed", "empty_source_allocation": await empty_source_allocation(db, pid, body.source_warehouse, body.source_bin)}
        source_key = {"product_id": pid, "bin_id": body.source_bin, "warehouse_id": body.source_warehouse}
        debited = await db.stock.find_one({**source_key, "transfer_debit": key})
        if not debited:
            result = await db.stock.update_one({**source_key, "removed": {"$ne": True}, "qty": {"$eq": body.expected_quantity, "$gte": body.quantity}, "transfer_debit": {"$ne": key}, **available_filter(body.quantity)}, {"$inc": {"qty": -body.quantity}, "$addToSet": {"transfer_debit": key}})
            if not result.modified_count and not await db.stock.find_one({**source_key, "transfer_debit": key}):
                await db.stock_transfers.update_one({"_id": key}, {"$set": {"status": "rejected"}})
                raise HTTPException(409, "Stock changed or quantity is insufficient. Refresh the source bin")
        destination_key = {"product_id": pid, "bin_id": body.destination_bin, "warehouse_id": body.destination_warehouse}
        try:
            await db.stock.update_one(destination_key, {"$setOnInsert": {"id": nid(), "qty": 0}}, upsert=True)
        except DuplicateKeyError:
            pass
        await db.stock.update_one({**destination_key, "transfer_credit": {"$ne": key}}, {"$inc": {"qty": body.quantity}, "$set": {"removed": False}, "$addToSet": {"transfer_credit": key}})
        for side, delta, location, code in [("out", -body.quantity, source_key, operation["source_code"]), ("in", body.quantity, destination_key, operation["destination_code"])]:
            move_id = f"{key}:{side}"
            movement = {"id": move_id, "at": operation["at"], "type": f"transfer_{side}", **location, "bin_code": code, "sku": operation["sku"], "product_name": operation["product_name"], "delta": delta, "ref": {"type": "stock_transfer", "id": key}, "user_name": operation["user_name"], "note": f"{body.reason} · {body.source_warehouse}/{operation['source_code']} → {body.destination_warehouse}/{operation['destination_code']}"}
            await db.movements.update_one({"id": move_id}, {"$setOnInsert": movement}, upsert=True)
        await db.audit_logs.update_one({"id": key}, {"$setOnInsert": {"id": key, "at": operation["at"], "action": "stock.transfer", "entity": "product", "entity_id": pid, "user_id": user["id"], "user_name": operation["user_name"], "role": user["role"], "details": request}}, upsert=True)
        await db.stock_transfers.update_one({"_id": key}, {"$set": {"status": "completed", "completed_at": iso()}})
        return {"ok": True, "id": key, "status": "completed", "empty_source_allocation": await empty_source_allocation(db, pid, body.source_warehouse, body.source_bin)}

    async def resume_pending():
        pending = await db.stock_transfers.find({"status": "pending"}).to_list(1000)
        for operation in pending:
            request = dict(operation["request"])
            pid = request.pop("product_id")
            try:
                await transfer(pid, TransferIn(**request, client_ref=operation["client_ref"]), operation["actor"])
            except Exception:
                logging.getLogger(__name__).exception("Could not resume stock transfer %s", operation["id"])
    return resume_pending
