"""Durable, retry-safe stock ledgers; no replica-set transaction requirement.

Each physical stock change and its applied marker share one MongoDB document.
Intermediate states can be resumed after interruption without posting stock twice.
"""
import hashlib
import logging
from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from inventory_mode import INTERNAL
from .stock import available_filter
from .lock import serialized

PROJECTION = {"_id": 0}

class TransferService:
    def __init__(self, db, ensure, iso, nid, reserved_qty):
        self.db, self.ensure, self.iso, self.nid, self.reserved_qty = db, ensure, iso, nid, reserved_qty

    def access(self, user, warehouse):
        self.ensure(user, warehouse)
        if not INTERNAL:
            raise HTTPException(409, "Warehouse transfers require internal inventory mode")

    async def get(self, identity, user, side=None):
        row = await self.db.warehouse_transfers.find_one({"id": identity}, PROJECTION)
        if not row:
            raise HTTPException(404, "Transfer not found")
        if side:
            self.access(user, row[f"{side}_warehouse"])
        else:
            try:
                self.access(user, row["source_warehouse"])
            except HTTPException:
                self.access(user, row["destination_warehouse"])
        return row

    def source(self, row):
        return {"product_id": row["product_id"], "warehouse_id": row["source_warehouse"], "bin_id": row["source_bin"]}

    async def event(self, row, action, user, note="", delta=0, side="source", token=None):
        identity = f"warehouse-transfer:{row['id']}:{token or action}"
        at = self.iso()
        details = {"number": row["number"], "method": row["method"], "note": note, "quantity": abs(delta), "source_warehouse": row["source_warehouse"], "destination_warehouse": row["destination_warehouse"]}
        await self.db.audit_logs.update_one({"id": identity}, {"$setOnInsert": {"id": identity, "at": at, "action": f"stock.transfer.{action}", "entity": "product", "entity_id": row["product_id"], "user_id": user["id"], "user_name": user["name"], "role": user["role"], "details": details}}, upsert=True)
        await self.db.movements.update_one({"id": identity}, {"$setOnInsert": {"id": identity, "at": at, "type": f"transfer_{action}", "product_id": row["product_id"], "sku": row["sku"], "product_name": row["product_name"], "warehouse_id": row[f"{side}_warehouse"], "bin_id": row[f"{side}_bin"], "bin_code": row[f"{side}_code"], "delta": delta, "ref": {"type": "warehouse_transfer", "id": row["id"], "number": row["number"]}, "user_name": user["name"], "note": f"{row['number']} · {row['method']} · {note or row['reason']}"}}, upsert=True)

    async def create(self, body, user):
        self.access(user, body.source_warehouse)
        key = hashlib.sha256(f"{user['id']}:{body.client_ref}".encode()).hexdigest()
        request = body.model_dump(mode="json")
        old = await self.db.warehouse_transfers.find_one({"_id": key})
        if old:
            if old["request"] != request:
                raise HTTPException(409, "Transfer reference already used with different details")
            await self.event(old, "draft", user)
            return await self.get(key, user)
        product = await self.db.products.find_one({"id": body.product_id, "archived": {"$ne": True}})
        source = await self.db.bins.find_one({"id": body.source_bin, "warehouse_id": body.source_warehouse, "active": True})
        target = await self.db.bins.find_one({"id": body.destination_bin, "warehouse_id": body.destination_warehouse, "active": True})
        if not product or not source or not target:
            raise HTTPException(422, "Choose an active product and active source/destination bins")
        rig = await self.db.rigs.find_one({"id": body.rig_id}) if body.method == "rig_pickup" else None
        if body.method == "rig_pickup" and (not rig or rig.get("active") is False):
            raise HTTPException(422, "Choose an active transporting rig")
        try:
            counter = await self.db.counters.find_one_and_update({"_id": "warehouse_transfer"}, {"$inc": {"seq": 1}}, upsert=True, return_document=ReturnDocument.AFTER)
        except DuplicateKeyError:
            counter = await self.db.counters.find_one_and_update({"_id": "warehouse_transfer"}, {"$inc": {"seq": 1}}, return_document=ReturnDocument.AFTER)
        row = {"_id": key, "id": key, **request, "request": request, "number": f"TR-{counter['seq']:04d}", "status": "draft", "received_quantity": 0, "receipts": {}, "sku": product["sku"], "product_name": product["name"], "unit": product.get("unit", "ea"), "source_code": source["code"], "destination_code": target["code"], "rig_number": (rig or {}).get("number", ""), "created_at": self.iso(), "created_by": user["name"]}
        try:
            await self.db.warehouse_transfers.insert_one(row)
        except DuplicateKeyError:
            return await self.create(body, user)
        await self.event(row, "draft", user)
        return await self.get(key, user)

    @serialized
    async def ready(self, identity, user):
        row = await self.get(identity, user, "source")
        if row["status"] == "ready":
            await self.event(row, "ready", user)
            return row
        if row["status"] not in ("draft", "preparing"):
            raise HTTPException(409, "Only a draft can be made ready")
        # Validate destination again before reserving, without restricting source staff to it.
        for side in ("source", "destination"):
            if not await self.db.bins.find_one({"id": row[f"{side}_bin"], "warehouse_id": row[f"{side}_warehouse"], "active": True}):
                raise HTTPException(409, "A transfer bin is no longer active")
        await self.db.warehouse_transfers.update_one({"id": identity, "status": "draft"}, {"$set": {"status": "preparing", "operation_actor": {k: user.get(k) for k in ("id", "name", "role", "warehouse_id")}}})
        row = await self.get(identity, user, "source")
        if row["status"] == "ready":
            return row
        if row["status"] != "preparing":
            raise HTTPException(409, "Transfer state changed; refresh")
        path = f"warehouse_transfer.{identity}"
        stock = await self.db.stock.find_one(self.source(row)) or {}
        if not stock.get("warehouse_transfer", {}).get(identity):
            rows = await self.db.stock.find({"product_id": row["product_id"], "warehouse_id": row["source_warehouse"], "removed": {"$ne": True}}).to_list(10000)
            # reserved_qty includes trip reservations and existing transfer reservations.
            available = sum(r.get("qty", 0) for r in rows) - await self.reserved_qty(row["product_id"], row["source_warehouse"])
            result = None
            if available >= row["quantity"]:
                result = await self.db.stock.update_one({**self.source(row), **available_filter(row["quantity"]), "removed": {"$ne": True}, path: {"$exists": False}}, {"$inc": {"transfer_reserved": row["quantity"]}, "$set": {path: {"status": "reserved", "quantity": row["quantity"]}}})
            if not result or not result.modified_count:
                stock = await self.db.stock.find_one(self.source(row)) or {}
                if not stock.get("warehouse_transfer", {}).get(identity):
                    await self.db.warehouse_transfers.update_one({"id": identity, "status": "preparing"}, {"$set": {"status": "draft"}})
                    raise HTTPException(409, "Not enough unreserved stock. Refresh the source bin")
        await self.event(row, "ready", user)
        await self.db.warehouse_transfers.update_one({"id": identity, "status": "preparing"}, {"$set": {"status": "ready", "ready_at": self.iso()}})
        return await self.get(identity, user)

    @serialized
    async def dispatch(self, identity, user):
        row = await self.get(identity, user, "source")
        if row["status"] in ("in_transit", "received"):
            return row
        if row["status"] not in ("ready", "dispatching"):
            raise HTTPException(409, "Make the transfer ready before dispatch")
        if row["method"] == "freight" and not row["consignment_number"]:
            raise HTTPException(422, "Freight dispatch requires a consignment number")
        await self.db.warehouse_transfers.update_one({"id": identity, "status": "ready"}, {"$set": {"status": "dispatching", "operation_actor": {k: user.get(k) for k in ("id", "name", "role", "warehouse_id")}}})
        row = await self.get(identity, user, "source")
        if row["status"] in ("in_transit", "received"):
            return row
        if row["status"] != "dispatching":
            raise HTTPException(409, "Transfer state changed; refresh")
        path = f"warehouse_transfer.{identity}.status"
        await self.db.stock.update_one({**self.source(row), path: "reserved", "qty": {"$gte": row["quantity"]}}, {"$inc": {"qty": -row["quantity"], "transfer_reserved": -row["quantity"]}, "$set": {path: "dispatched"}})
        stock = await self.db.stock.find_one(self.source(row)) or {}
        if stock.get("warehouse_transfer", {}).get(identity, {}).get("status") != "dispatched":
            raise HTTPException(409, "Reserved stock changed; dispatch needs review")
        await self.event(row, "dispatch", user, delta=-row["quantity"])
        await self.db.warehouse_transfers.update_one({"id": identity, "status": "dispatching"}, {"$set": {"status": "in_transit", "dispatched_at": self.iso(), "dispatched_by": user["name"]}})
        return await self.get(identity, user)

    @serialized
    async def cancel(self, identity, body, user):
        row = await self.get(identity, user, "source")
        if row["status"] == "cancelled":
            return row
        if row["status"] not in ("draft", "ready", "cancelling"):
            raise HTTPException(409, "Only a draft or ready transfer can be cancelled")
        await self.db.warehouse_transfers.update_one({"id": identity, "status": {"$in": ["draft", "ready"]}}, {"$set": {"status": "cancelling", "operation_actor": {k: user.get(k) for k in ("id", "name", "role", "warehouse_id")}, "cancel_reason": body.reason}})
        row = await self.get(identity, user, "source")
        if row["status"] != "cancelling":
            raise HTTPException(409, "Transfer state changed; refresh")
        path = f"warehouse_transfer.{identity}.status"
        await self.db.stock.update_one({**self.source(row), path: "reserved"}, {"$inc": {"transfer_reserved": -row["quantity"]}, "$set": {path: "cancelled"}})
        await self.event(row, "cancel", user, row["cancel_reason"])
        await self.db.warehouse_transfers.update_one({"id": identity, "status": "cancelling"}, {"$set": {"status": "cancelled", "cancelled_at": self.iso()}})
        return await self.get(identity, user)

    @serialized
    async def receive(self, identity, body, user):
        row = await self.get(identity, user, "destination")
        token = hashlib.sha256(body.client_ref.encode()).hexdigest()
        request = body.model_dump()
        previous = row["receipts"].get(token)
        if previous:
            if previous["request"] != request:
                raise HTTPException(409, "Receipt reference already used with different details")
            if previous.get("complete"):
                return row
        else:
            if row["status"] != "in_transit" or row.get("receipt_pending"):
                raise HTTPException(409, "Transfer is not ready for another receipt; retry any pending receipt first")
            if body.expected_received != row["received_quantity"]:
                raise HTTPException(409, "Received quantity changed; refresh")
            remaining = row["quantity"] - row["received_quantity"]
            if body.quantity > remaining:
                raise HTTPException(422, "Cannot receive more than the outstanding quantity")
            if body.quantity < remaining and len(body.note) < 3:
                raise HTTPException(422, "A partial receipt requires a discrepancy note")
            if not await self.db.bins.find_one({"id": row["destination_bin"], "warehouse_id": row["destination_warehouse"], "active": True}):
                raise HTTPException(409, "Destination bin is no longer active")
            receipt = {"request": request, "at": self.iso(), "user": {k: user.get(k) for k in ("id", "name", "role", "warehouse_id")}}
            claimed = await self.db.warehouse_transfers.update_one({"id": identity, "status": "in_transit", "received_quantity": body.expected_received, "receipt_pending": {"$exists": False}}, {"$set": {"receipt_pending": token, f"receipts.{token}": receipt}})
            if not claimed.modified_count:
                raise HTTPException(409, "Receipt changed; refresh before receiving")
        destination = {"product_id": row["product_id"], "warehouse_id": row["destination_warehouse"], "bin_id": row["destination_bin"]}
        marker = f"{identity}:{token}"
        try:
            await self.db.stock.update_one(destination, {"$setOnInsert": {"id": self.nid(), "qty": 0}}, upsert=True)
        except DuplicateKeyError:
            pass
        await self.db.stock.update_one({**destination, "warehouse_receipt": {"$ne": marker}}, {"$inc": {"qty": body.quantity}, "$set": {"removed": False}, "$addToSet": {"warehouse_receipt": marker}})
        await self.event(row, "receive", user, body.note, body.quantity, "destination", token)
        total = body.expected_received + body.quantity
        await self.db.warehouse_transfers.update_one({"id": identity, "receipt_pending": token}, {"$set": {"received_quantity": total, "status": "received" if total == row["quantity"] else "in_transit", f"receipts.{token}.complete": True, "last_received_at": self.iso(), "received_by": body.received_by}, "$unset": {"receipt_pending": ""}})
        return await self.get(identity, user)

    async def resume(self):
        from .schema import Receipt, Cancel
        rows = await self.db.warehouse_transfers.find({"$or": [{"status": {"$in": ["preparing", "dispatching", "cancelling"]}}, {"receipt_pending": {"$exists": True}}]}).to_list(10000)
        for row in rows:
            try:
                actor = row.get("operation_actor")
                if row.get("receipt_pending"):
                    receipt = row["receipts"][row["receipt_pending"]]
                    await self.receive(row["id"], Receipt(**receipt["request"]), receipt["user"])
                elif row["status"] == "preparing":
                    await self.ready(row["id"], actor)
                elif row["status"] == "dispatching":
                    await self.dispatch(row["id"], actor)
                elif row["status"] == "cancelling":
                    await self.cancel(row["id"], Cancel(reason=row["cancel_reason"]), actor)
            except Exception:
                logging.getLogger(__name__).exception("Transfer %s requires retry", row["number"])
