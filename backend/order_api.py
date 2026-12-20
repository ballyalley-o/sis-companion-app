from warehouse import WarehouseId, WAREHOUSE_IDS
"""Rig/customer dispatch orders with durable, idempotent per-bin allocations.

Works with standalone MongoDB. Stock bucket writes are atomic; multi-bin work is
journalled and resumable, not presented as a multi-document transaction.
"""
from domain.transfer.stock import available_filter, available_quantity
import hashlib
import json
import re
from datetime import date, datetime, timezone
from typing import Literal
from types import SimpleNamespace
import uuid
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from inventory_mode import INTERNAL

NOPROJ = {"_id": 0}
FINAL = {"cancelled", "completed", "aborted"}

class OrderLineIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    product_id: str = Field(min_length=1, max_length=100)
    qty: int = Field(ge=1, le=1000000)

class SupplierLineIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=200)
    supplier: str = Field(default="", max_length=160)
    qty: float | None = Field(default=None, gt=0, le=1000000, allow_inf_nan=False)
    note: str = Field(default="", max_length=1000)

class ManualLineIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=200)
    sku: str = Field(default="", max_length=100)
    qty: float = Field(gt=0, le=1000000, allow_inf_nan=False)
    unit: str = Field(default="ea", min_length=1, max_length=40)
    note: str = Field(default="", max_length=1000)
    include_manifest: bool = True

class PackageDimensionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["pallet", "carton", "stillage", "other"]
    package_number: int = Field(ge=1, le=10000)
    length_mm: float = Field(gt=0, le=100000, allow_inf_nan=False)
    width_mm: float = Field(gt=0, le=100000, allow_inf_nan=False)
    height_mm: float = Field(gt=0, le=100000, allow_inf_nan=False)

class OrderIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    recipient_type: Literal["rig", "customer", "warehouse"]
    warehouse_id: WarehouseId
    order_number: str = Field(default="", max_length=100)
    destination_site: str = Field(default="", max_length=120)
    representative_name: str = Field(default="", min_length=0, max_length=160)
    dispatch_type: Literal["collection", "delivery", "freight"]
    dispatch_date: str = Field(default="", max_length=10)
    contact_number: str = Field(default="", max_length=80)
    vehicle_registration: str = Field(default="", max_length=80)
    connote_number: str = Field(default="", max_length=160)
    pickup_address: str = Field(default="", max_length=1000)
    box_count: int = Field(default=0, ge=0, le=10000)
    other_package_count: int = Field(default=0, ge=0, le=10000)
    other_package_description: str = Field(default="", max_length=200)
    freight_handler: str = Field(default="", max_length=160)
    rig_number: str = Field(default="", max_length=80)
    customer_name: str = Field(default="", max_length=200)
    delivery_address: str = Field(default="", max_length=1000)
    status: Literal["draft", "preparing", "ready", "on_hold"] = "ready"
    pallet_count: int = Field(default=0, ge=0, le=10000)
    stillage_count: int = Field(default=0, ge=0, le=10000)
    notes: str = Field(default="", max_length=4000)
    package_dimensions: list[PackageDimensionIn] = Field(default_factory=list, max_length=1000)
    manual_items: list[ManualLineIn] = Field(default_factory=list, max_length=100)
    supplier_items: list[SupplierLineIn] = Field(default_factory=list, max_length=100)
    items: list[OrderLineIn] = Field(default_factory=list, max_length=100)
    @model_validator(mode="after")
    def recipient(self):
        if self.dispatch_date:
            date.fromisoformat(self.dispatch_date)
        if self.status != "draft" and (not (self.items or self.supplier_items or self.manual_items) or not self.representative_name):
            raise ValueError("Enter a representative and at least one product")
        if self.recipient_type == "warehouse":
            if self.status != "draft" and self.destination_site not in WAREHOUSE_IDS:raise ValueError("Choose the destination warehouse")
            self.customer_name = "Legion / SIS " + ("Townsville" if self.destination_site == "TOWNSVILLE" else self.destination_site)
            self.rig_number = ""
        elif self.recipient_type == "customer":
            if self.status != "draft" and not self.customer_name:
                raise ValueError("Enter the customer name")
            self.rig_number = ""
        else:
            self.customer_name = "Legion Drilling"
            self.rig_number = self.rig_number.upper()
        if self.status != "draft" and self.dispatch_type in {"delivery", "freight"} and not self.delivery_address:
            raise ValueError("Enter the delivery address")
        if self.dispatch_type == "collection":
            self.delivery_address = ""
        if len({line.product_id for line in self.items}) != len(self.items):
            raise ValueError("Use one line per product and adjust its quantity")
        counts = {"pallet": self.pallet_count, "carton": self.box_count, "stillage": self.stillage_count, "other": self.other_package_count}
        seen = set()
        for package in self.package_dimensions:
            key = (package.kind, package.package_number)
            if key in seen or package.package_number > counts[package.kind]:
                raise ValueError("Each package needs a unique number within its packing count")
            seen.add(key)
        return self

class CreateIn(OrderIn):
    client_ref: str = Field(min_length=8, max_length=100)
    allow_waiting_stock: bool = False

class EditIn(OrderIn):
    client_ref: str = Field(min_length=8, max_length=100)
    expected_updated_at: str
    allow_waiting_stock: bool = False

class OperationIn(BaseModel):
    client_ref: str = Field(min_length=8, max_length=100)

class StatusIn(BaseModel):
    status: Literal["ready", "on_hold", "dispatched", "completed"]

class OrderService:
    def __init__(self, db, audit, iso):
        self.db, self.audit, self.iso = db, audit, iso
    async def record(self, oid):
        order = await self.db.orders.find_one({"id": oid}, NOPROJ)
        if not order:
            raise HTTPException(404, "Order not found")
        return order
    async def preview(self, body, order=None):
        bins = await self.db.bins.find({"warehouse_id": body.warehouse_id, "active": True}, NOPROJ).to_list(10000)
        allowed = {b["id"] for b in bins}
        lines = []
        for line in body.items:
            product = await self.db.products.find_one({"id": line.product_id, "archived": {"$ne": True}}, NOPROJ)
            if not product:
                raise HTTPException(422, "An order product no longer exists; refresh your selection")
            rows = await self.db.stock.find({"warehouse_id": body.warehouse_id, "product_id": line.product_id, "bin_id": {"$in": list(allowed)}, "qty": {"$gt": 0}}, NOPROJ).to_list(10000)
            available = sum(available_quantity(row) for row in rows)
            if order and order["warehouse_id"] == body.warehouse_id:
                available += sum(held["qty"] for row, held in await self.ledgers(order) if row["product_id"] == line.product_id and row["bin_id"] in allowed and not held.get("returned"))
            lines.append({"product_id": product["id"], "sku": product["sku"], "name": product["name"], "unit": product.get("unit", "ea"), "qty": line.qty, "available_qty": available, "short_qty": max(0, line.qty - available), "needs_po": line.qty > available})
        return {"items": lines, "needs_po": any(line["needs_po"] for line in lines), "total_item": sum(line["qty"] for line in lines), "item_line_count": len(lines), "total_pallet_stillage": body.pallet_count + body.stillage_count}
    async def next_manifest(self):
        try:
            await self.db.counters.update_one({"_id": "order_manifest"}, {"$max": {"seq": 13}}, upsert=True)
        except DuplicateKeyError:
            pass
        counter = await self.db.counters.find_one_and_update({"_id": "order_manifest"}, {"$inc": {"seq": 1}}, return_document=ReturnDocument.AFTER)
        return str(counter["seq"]).zfill(4)
    async def ledgers(self, order):
        path = f"order_allocation.{order['id']}"
        rows = await self.db.stock.find({path: {"$exists": True}}).to_list(10000)
        return [(row, row["order_allocation"][order["id"]]) for row in rows]
    async def summary(self, order):
        allocations = []
        quantities = {}
        for row, held in await self.ledgers(order):
            qty = 0 if held.get("returned") else held["qty"]
            quantities[row["product_id"]] = quantities.get(row["product_id"], 0) + qty
            allocations.append({"product_id": row["product_id"], "stock_id": row["id"], "bin_id": row["bin_id"], "bin_code": held["bin_code"], "qty": held["qty"], "returned": held.get("returned", False)})
        lines = [{**line, "allocated_qty": quantities.get(line["product_id"], 0), "remaining_qty": max(0, line["qty"] - quantities.get(line["product_id"], 0)), "needs_po": quantities.get(line["product_id"], 0) < line["qty"]} for line in order["items"]]
        return lines, allocations
    async def movement(self, order, row, held, op, delta, user, kind):
        mid = f"order:{order['id']}:{row['id']}:{op}"
        line = next(line for line in order["items"] if line["product_id"] == row["product_id"])
        await self.db.movements.update_one({"id": mid}, {"$setOnInsert": {"id": mid, "at": self.iso(), "type": kind, "warehouse_id": order["warehouse_id"], "bin_id": row["bin_id"], "bin_code": held["bin_code"], "product_id": line["product_id"], "sku": line["sku"], "product_name": line["name"], "delta": delta, "ref": {"type": "order", "id": order["id"], "number": order.get("manifest_id")}, "user_name": user["name"], "rig_number": order.get("rig_number"), "note": f"Manifest {order.get('manifest_id', 'pending')}"}}, upsert=True)
    async def allocate(self, order, op, user):
        bins = await self.db.bins.find({"warehouse_id": order["warehouse_id"], "active": True}, NOPROJ).sort("code", 1).to_list(10000)
        for line in order["items"]:
            current, _ = await self.summary(order)
            needed = next(i["remaining_qty"] for i in current if i["product_id"] == line["product_id"])
            if needed <= 0:
                continue
            for bin_ in bins:
                if needed <= 0:
                    break
                path = f"order_allocation.{order['id']}"
                for attempt in range(5):
                    row = await self.db.stock.find_one({"product_id": line["product_id"], "bin_id": bin_["id"], "warehouse_id": order["warehouse_id"]})
                    if not row or row.get("qty", 0) <= 0:
                        break
                    held = row.get("order_allocation", {}).get(order["id"], {})
                    if op in held.get("operations", {}):
                        break
                    take = min(needed, available_quantity(row))
                    if take <= 0:
                        break
                    result = await self.db.stock.update_one({"id": row["id"], "qty": {"$gte": take}, **available_filter(take), f"{path}.operations.{op}": {"$exists": False}}, {"$inc": {"qty": -take, f"{path}.qty": take}, "$set": {f"{path}.operations.{op}": take, f"{path}.returned": False, f"{path}.bin_code": bin_["code"]}})
                    if result.modified_count:
                        needed -= take
                        break
        # Rebuild movement records from durable stock operations, including a resumed attempt.
        for row, held in await self.ledgers(order):
            if op in held.get("operations", {}):
                await self.movement(order, row, held, op, -held["operations"][op], user, "order_allocate")
        return await self.summary(order)
    async def restore(self, order, user, restore_op="cancel", movement_kind="order_cancel"):
        path = f"order_allocation.{order['id']}"
        for row, held in await self.ledgers(order):
            if not held.get("returned"):
                result = await self.db.stock.update_one({"id": row["id"], f"{path}.returned": False, f"{path}.qty": held["qty"]}, {"$inc": {"qty": held["qty"]}, "$set": {f"{path}.returned": True, f"{path}.restore_operation": restore_op, f"{path}.restore_kind": movement_kind}})
                if not result.modified_count:
                    raise RuntimeError("Stock allocation changed during cancellation")
            for allocation_op, qty in held.get("operations", {}).items():
                await self.movement(order, row, held, allocation_op, -qty, user, "order_allocate")
            saved_op = held.get("restore_operation", restore_op)
            saved_kind = held.get("restore_kind", movement_kind)
            await self.movement(order, row, held, saved_op, held["qty"], user, saved_kind)
        return await self.summary(order)
    async def clean(self, oid):
        path = f"order_allocation.{oid}"
        await self.db.stock.update_many({path: {"$exists": True}}, {"$unset": {path: ""}})
    async def operate(self, oid, op, kind, user, allow_waiting=True, edit=None):
        owner = uuid.uuid4().hex
        try:
            await self.db.order_locks.insert_one({"_id": oid, "owner": owner, "at": self.iso()})
        except DuplicateKeyError:
            raise HTTPException(409, "This order has an operation in progress. If a server restart interrupted it, contact an administrator for recovery.")
        committed = False
        try:
            order = await self.record(oid)
            if order.get("operations", {}).get(op):
                return order
            if order["status"] in FINAL or order["status"] == "dispatched":
                if kind == "cancel" and order["status"] == "cancelled":
                    return order
                raise HTTPException(409, "This order can no longer allocate or return stock")
            if kind == "allocate" and order["status"] not in ("waiting_for_stock", "processing") and not order.get("attention_required"):
                raise HTTPException(409, "This order does not need another stock allocation")
            pending = order.get("pending_operation")
            if kind == "edit" and not pending:
                if order.get("attention_required"):
                    raise HTTPException(409, "Finish the interrupted operation before editing")
                if edit is None or order["updated_at"] != edit.expected_updated_at:
                    raise HTTPException(409, "Order changed. Reload it before saving your edits")
                if order["status"] not in {"ready", "on_hold", "waiting_for_stock", "draft", "preparing"}:
                    raise HTTPException(409, "Only open orders can be edited")
                if "manual_items" not in edit.model_fields_set and order.get("manual_items"):
                    edit.manual_items = [ManualLineIn(**line) for line in order["manual_items"]]
                availability = await self.preview(edit, order)
                if edit.status not in ("draft","preparing") and availability["needs_po"] and not edit.allow_waiting_stock:
                    raise HTTPException(409, "NEEDS PO: confirm saving this order as Waiting for stock")
                raw = edit.model_dump(exclude={"client_ref", "expected_updated_at", "allow_waiting_stock"})
                before = {key: order.get(key) for key in raw}
                same_stock = order["warehouse_id"] == raw["warehouse_id"] and sorted((line["product_id"], line["qty"]) for line in order["items"]) == sorted((line["product_id"], line["qty"]) for line in raw["items"])
                same_stock = same_stock and ((order["status"] in ("draft","preparing")) == (raw["status"] in ("draft","preparing")))
                if same_stock:
                    at = self.iso()
                    new_status = raw["status"] if order["status"] != "waiting_for_stock" else order["status"]
                    await self.db.orders.update_one({"id": oid}, {"$set": {**raw, "items": order["items"], "requested_status": raw["status"], "status": new_status, "total_pallet_stillage": raw["pallet_count"] + raw["stillage_count"], "updated_at": at, f"operations.{op}": True}, "$push": {"history": {"at": at, "status": new_status, "by": user["name"], "action": "edit", "before": before, "after": raw}}})
                    committed = True
                    await self.audit(user, "order.edit", "order", oid, {"manifest_id": order.get("manifest_id")})
                    return await self.record(oid)
                pending = {"id": op, "kind": kind, "allow_waiting": True, "phase": "restore_edit", "body": raw, "before": before, "preview": availability}
            if pending and (pending["id"] != op or pending["kind"] != kind) and kind != "cancel":
                raise HTTPException(409, "Retry the interrupted operation before starting another")
            pending = pending if pending and pending["id"] == op and pending["kind"] == kind else {"id": op, "kind": kind, "allow_waiting": allow_waiting}
            allow_waiting = pending["allow_waiting"]
            await self.db.orders.update_one({"id": oid}, {"$set": {"pending_operation": pending, "attention_required": False}})
            if kind == "edit" and pending.get("phase") == "restore_edit":
                await self.restore(order, user, f"edit_{op}", "order_edit_return")
                await self.clean(oid)
                raw = pending["body"]
                pending["phase"] = "allocate_edit"
                await self.db.orders.update_one({"id": oid}, {"$set": {**raw, "requested_status": raw["status"], "status": "processing", "items": pending["preview"]["items"], "total_item": pending["preview"]["total_item"], "item_line_count": pending["preview"]["item_line_count"], "total_pallet_stillage": pending["preview"]["total_pallet_stillage"], "allocations": [], "pending_operation": pending}})
                order = await self.record(oid)
            if not order.get("manifest_id") and order.get("requested_status") not in ("draft","preparing"):
                manifest = await self.next_manifest()
                await self.db.orders.update_one({"id": oid}, {"$set": {"manifest_id": manifest}})
                order["manifest_id"] = manifest
            if kind == "cancel":
                lines, allocations = await self.restore(order, user)
                lines = [{**line, "remaining_qty": 0, "needs_po": False} for line in lines]
                status = "cancelled"
            elif order.get("requested_status") in ("draft","preparing"):
                lines, allocations = await self.summary(order)
                lines = [{**line,"allocated_qty":0,"needs_po":False} for line in lines]
                status = order["requested_status"]
            else:
                lines, allocations = await self.summary(order)
                # A completed rollback may have left only returned journal entries if cleanup failed.
                if not order.get("pending_operation"):
                    path = f"order_allocation.{oid}"
                    await self.db.stock.update_many({f"{path}.returned": True}, {"$unset": {path: ""}})
                    lines, allocations = await self.summary(order)
                needed = SimpleNamespace(warehouse_id=order["warehouse_id"], pallet_count=order["pallet_count"], stillage_count=order["stillage_count"], items=[SimpleNamespace(product_id=line["product_id"], qty=line["remaining_qty"]) for line in lines])
                if pending.get("phase") != "rollback":
                    availability = await self.preview(needed)
                    if not availability["needs_po"]:
                        lines, allocations = await self.allocate(order, op, user)
                    if any(line["remaining_qty"] for line in lines):
                        pending["phase"] = "rollback"
                        await self.db.orders.update_one({"id": oid}, {"$set": {"pending_operation": pending}})
                if pending.get("phase") == "rollback":
                    lines, allocations = await self.restore(order, user, f"rollback_{op}", "order_rollback")
                    full_request = SimpleNamespace(warehouse_id=order["warehouse_id"], pallet_count=order["pallet_count"], stillage_count=order["stillage_count"], items=[SimpleNamespace(product_id=line["product_id"], qty=line["qty"]) for line in lines])
                    availability = await self.preview(full_request)
                    by_product = {line["product_id"]: line for line in availability["items"]}
                    lines = [{**line, "allocated_qty": 0, "remaining_qty": line["qty"], "available_qty": by_product[line["product_id"]]["available_qty"], "short_qty": by_product[line["product_id"]]["short_qty"], "needs_po": by_product[line["product_id"]]["needs_po"]} for line in lines]
                    status = "waiting_for_stock" if allow_waiting else "aborted"
                else:
                    lines = [{**line, "short_qty": 0, "needs_po": False} for line in lines]
                    status = order.get("requested_status", "ready")
            at = self.iso()
            await self.db.orders.update_one({"id": oid}, {"$set": {"items": lines, "allocations": allocations, "status": status, "updated_at": at, "pending_operation": None, "attention_required": False, f"operations.{op}": True}, "$push": {"history": {"at": at, "status": status, "by": user["name"], "action": kind, **({"before": pending["before"], "after": pending["body"]} if kind == "edit" else {})}}})
            committed = True
            if status in ("cancelled", "aborted", "waiting_for_stock"):
                await self.clean(oid)
            await self.audit(user, f"order.{kind}", "order", oid, {"manifest_id": order.get("manifest_id"), "status": status})
            if status == "aborted":
                raise HTTPException(409, "Stock changed before creation. Allocations were returned. Review stock and confirm Waiting for stock before trying again.")
            return await self.record(oid)
        except HTTPException:
            raise
        except Exception:
            if committed:
                raise HTTPException(503, "The order was saved. Refresh before trying another action.")
            await self.db.orders.update_one({"id": oid}, {"$set": {"attention_required": True, "updated_at": self.iso()}})
            raise HTTPException(503, "Stock processing was interrupted. Open the order and retry its pending operation; do not create a duplicate order.")
        finally:
            await self.db.order_locks.delete_one({"_id": oid, "owner": owner})
    async def create(self, body, user):
        raw = body.model_dump(exclude={"client_ref", "allow_waiting_stock"})
        fingerprint = hashlib.sha256(json.dumps(raw, sort_keys=True).encode()).hexdigest()
        key = user["id"] + ":" + body.client_ref
        existing = await self.db.orders.find_one({"request_key": key}, NOPROJ)
        if existing:
            if existing["fingerprint"] != fingerprint:
                raise HTTPException(409, "This submission reference belongs to a different order; start a new order")
            if existing["status"] == "aborted":
                raise HTTPException(409, "The earlier submission was cancelled due to changing stock. Review and submit a new reference.")
            return existing
        preview = await self.preview(body)
        if body.status not in ("draft","preparing") and preview["needs_po"] and not body.allow_waiting_stock:
            raise HTTPException(409, "NEEDS PO: confirm creating this order as Waiting for stock")
        oid, at = uuid.uuid4().hex, self.iso()
        doc = {"id": oid, **raw, "requested_status": body.status, "status": "processing", "items": preview["items"], "total_item": preview["total_item"], "item_line_count": preview["item_line_count"], "total_pallet_stillage": preview["total_pallet_stillage"], "created_at": at, "updated_at": at, "created_by": user["name"], "created_by_id": user["id"], "request_key": key, "fingerprint": fingerprint, "allocations": [], "operations": {}, "pending_operation": {"id": "create", "kind": "create", "allow_waiting": body.allow_waiting_stock}, "history": []}
        try:
            await self.db.orders.insert_one(dict(doc))
        except DuplicateKeyError:
            return await self.create(body, user)
        return await self.operate(oid, "create", "create", user, body.allow_waiting_stock)


def register_order_routes(api, db, roles, scope_wh, ensure_wh_access, audit, iso):
    service = OrderService(db, audit, iso)
    async def scoped(oid, user):
        order = await service.record(oid)
        ensure_wh_access(user, order["warehouse_id"])
        return order
    def internal():
        if not INTERNAL:
            raise HTTPException(409, "Dispatch orders currently require internal inventory mode")
    @api.post("/orders/preview")
    async def preview(body: OrderIn, user=Depends(roles("manager", "admin"))):
        internal(); ensure_wh_access(user, body.warehouse_id)
        return await service.preview(body)
    @api.post("/orders")
    async def create(body: CreateIn, user=Depends(roles("manager", "admin"))):
        internal(); ensure_wh_access(user, body.warehouse_id)
        return await service.create(body, user)
    @api.get("/orders")
    async def listing(q: str = "", warehouse_id: str | None = None, status: str = "", page: int = 1, sort: Literal["order_number", "customer_name", "warehouse_id", "dispatch_type", "status", "total_item", "created_at"] = "created_at", direction: Literal["asc", "desc"] = "desc", user=Depends(roles("manager", "admin"))):
        if page < 1 or page > 100000 or len(q) > 200:
            raise HTTPException(422, "Invalid page or search")
        wh = scope_wh(user, warehouse_id)
        query = {"warehouse_id": wh} if wh else {}
        query["status"] = status if status else {"$ne": "aborted"}
        if q.strip():
            query["$or"] = [{field: {"$regex": re.escape(q.strip()), "$options": "i"}} for field in ("manifest_id", "order_number", "customer_name", "destination_site", "rig_number", "representative_name")]
        total = await db.orders.count_documents(query)
        rows = await db.orders.find(query, NOPROJ).sort([(sort, 1 if direction == "asc" else -1), ("id", 1)]).skip((page - 1) * 50).to_list(50)
        return {"items": rows, "total": total, "page": page, "has_more": page * 50 < total}
    @api.get("/orders/{oid}")
    async def detail(oid: str, user=Depends(roles("manager", "admin"))):
        order = await scoped(oid, user)
        if order.get("pending_operation") or order.get("attention_required"):
            order["items"], order["allocations"] = await service.summary(order)
        return order
    @api.post("/orders/{oid}/edit-preview")
    async def edit_preview(oid: str, body: OrderIn, user=Depends(roles("manager", "admin"))):
        internal()
        order = await scoped(oid, user)
        ensure_wh_access(user, body.warehouse_id)
        return await service.preview(body, order)
    @api.put("/orders/{oid}")
    async def edit_order(oid: str, body: EditIn, user=Depends(roles("manager", "admin"))):
        internal()
        await scoped(oid, user)
        ensure_wh_access(user, body.warehouse_id)
        op = "edit_" + hashlib.sha256((user["id"] + body.client_ref).encode()).hexdigest()
        return await service.operate(oid, op, "edit", user, edit=body)
    @api.post("/orders/{oid}/allocate")
    async def allocate(oid: str, body: OperationIn, user=Depends(roles("manager", "admin"))):
        internal(); await scoped(oid, user)
        op = hashlib.sha256(body.client_ref.encode()).hexdigest()
        return await service.operate(oid, op, "allocate", user)
    @api.post("/orders/{oid}/cancel")
    async def cancel(oid: str, user=Depends(roles("manager", "admin"))):
        internal(); await scoped(oid, user)
        return await service.operate(oid, "cancel", "cancel", user)
    @api.post("/orders/{oid}/retry")
    async def retry(oid: str, user=Depends(roles("manager", "admin"))):
        internal(); order = await scoped(oid, user)
        pending = order.get("pending_operation") or {"id": "create", "kind": "create", "allow_waiting": True}
        return await service.operate(oid, pending["id"], pending["kind"], user, pending["allow_waiting"])
    @api.post("/orders/{oid}/status")
    async def status(oid: str, body: StatusIn, user=Depends(roles("manager", "admin"))):
        internal(); order = await scoped(oid, user)
        owner = uuid.uuid4().hex
        try:
            await db.order_locks.insert_one({"_id": oid, "owner": owner, "at": iso()})
        except DuplicateKeyError:
            raise HTTPException(409, "Order processing is in progress")
        try:
            order = await scoped(oid, user)
            if order.get("pending_operation") or order.get("attention_required"):
                raise HTTPException(409, "Finish the interrupted operation first")
            if order["status"] in ("draft","preparing"):
                raise HTTPException(409,"Edit and review this order before allocating or dispatching stock")
            if body.status == order["status"]:
                if body.status in ("dispatched", "completed"):
                    await service.clean(oid)
                return order
            allowed = {"ready": {"on_hold"}, "on_hold": {"ready"}, "dispatched": {"ready"}, "completed": {"dispatched"}}
            if order["status"] not in allowed[body.status] or any(line.get("remaining_qty", line["qty"]) for line in order["items"]):
                raise HTTPException(409, "Stock must be fully allocated and the order in the correct status")
            at = iso()
            await db.orders.update_one({"id": oid, "status": order["status"]}, {"$set": {"status": body.status, "updated_at": at, f"{body.status}_at": at}, "$push": {"history": {"at": at, "status": body.status, "by": user["name"], "action": "status"}}})
            if body.status in ("dispatched", "completed"):
                await service.clean(oid)
            await audit(user, "order.status", "order", oid, {"status": body.status})
            return await scoped(oid, user)
        finally:
            await db.order_locks.delete_one({"_id": oid, "owner": owner})
    return service
