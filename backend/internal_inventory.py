from domain.rig.allocation_report import allocation_report
from warehouse import WarehouseId
from search_terms import SearchTerms
from domain.product.conflict import sku_conflict
from domain.product.location import LocationRemoval, LocationRemovalIn, visible_stock
"""Internal stock maintenance and scoped Excel export routes."""
from typing import Literal
from fastapi import Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field, ConfigDict
from pymongo.errors import DuplicateKeyError
from inventory_mode import INTERNAL, PROVIDER
from inventory_workbook import build_workbook
from equipment_handover import EquipmentHandover, tracker_row
from equipment_link_csv import latest_loans

class StockIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    warehouse_id: WarehouseId
    bin_id: str
    quantity: int = Field(ge=0, le=100000000)
    expected_quantity: int = Field(ge=0)
    reason: str = Field(min_length=3, max_length=500)

class FamilyEdit(BaseModel):
    name: str = Field(min_length=1, max_length=110)

class ProductEdit(BaseModel):
    terms: SearchTerms | None = None
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    sku: str | None = Field(default=None, min_length=1, max_length=80)
    expected_sku: str | None = None
    confirm_sku_change: bool = False
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(max_length=2000, default="")
    unit: str = Field(min_length=1, max_length=30)
    reorder_level: int = Field(ge=0)


def register_inventory_routes(api, db, current_user, roles, scope_wh, ensure_wh_access, audit, iso, nid):
    @api.get("/inventory-mode")
    async def mode(user=Depends(current_user)):
        return {"provider": PROVIDER, "database": "mongodb", "zoho_enabled": not INTERNAL}

    @api.patch("/products/{pid}")
    async def edit_product(pid: str, body: ProductEdit, user=Depends(roles("admin", "manager"))):
        if not INTERNAL:
            raise HTTPException(409, "Product editing is available in internal inventory mode")
        product = await db.products.find_one({"id": pid, "archived": {"$ne": True}})
        if not product:
            raise HTTPException(404, "Product not found")
        values = body.model_dump(exclude={"sku", "expected_sku", "confirm_sku_change"})
        if body.terms is None:
            values.pop("terms", None)
        sku = body.sku.upper() if body.sku else product["sku"]
        if sku != product["sku"]:
            if not body.confirm_sku_change or body.expected_sku != product["sku"]:
                raise HTTPException(409, "Confirm the SKU change after reviewing the current SKU")
            conflict = await db.products.find_one({"sku": sku, "id": {"$ne": pid}})
            if conflict:
                raise HTTPException(409, sku_conflict(conflict))
            if await db.products.find_one({"previous_skus":sku}):
                raise HTTPException(409,"This SKU belongs to a previous label. Choose another SKU.")
            values["sku"] = sku
        values["updated_at"] = iso()
        try:
            result = await db.products.update_one({"id": pid, "archived": {"$ne": True}, "sku": product["sku"]}, {"$set": values})
        except DuplicateKeyError:
            conflict = await db.products.find_one({"sku": sku})
            raise HTTPException(409, sku_conflict(conflict) if conflict else "SKU changed; refresh before retrying")
        if not result.matched_count:
            raise HTTPException(409, "Product changed; refresh before saving")
        await audit(user, "product.update", "product", pid, {"fields": list(values), "previous_sku": product["sku"], "sku": sku})
        return {"ok": True, "sku": sku, "updated_at": values["updated_at"]}

    @api.patch("/products/{pid}/family")
    async def edit_family(pid: str, body: FamilyEdit, user=Depends(roles("admin", "manager"))):
        if not INTERNAL:
            raise HTTPException(409, "Product editing requires internal inventory mode")
        product = await db.products.find_one({"id": pid, "archived": {"$ne": True}})
        if not product or not product.get("variant_group_id"):
            raise HTTPException(404, "Product family not found")
        name = body.name.strip()
        if not name:
            raise HTTPException(422, "Enter a product family name")
        at = iso()
        await db.products.update_many({"variant_group_id": product["variant_group_id"]}, [{"$set": {"variant_group_name": {"$literal": name}, "name": {"$concat": [{"$literal": name}, " — ", {"$ifNull": ["$variant_value", ""]}]}, "updated_at": at}}])
        await audit(user, "product.family_update", "product", pid, {"previous_name": product.get("variant_group_name"), "name": name})
        return {"ok": True, "updated_at": at}

    @api.delete("/products/{pid}/stock")
    async def remove_location(pid: str, body: LocationRemovalIn, user=Depends(roles("admin", "manager"))):
        return await LocationRemoval(db, ensure_wh_access, audit, iso).remove(pid, body, user)

    @api.put("/products/{pid}/stock")
    async def update_stock(pid: str, body: StockIn, user=Depends(roles("admin", "manager"))):
        if not INTERNAL:
            raise HTTPException(409, "Direct stock editing is available in internal mode only")
        ensure_wh_access(user, body.warehouse_id)
        if not body.reason.strip():
            raise HTTPException(422, "Enter the reason for this correction")
        product = await db.products.find_one({"id": pid, "archived": {"$ne": True}})
        location = await db.bins.find_one({"id": body.bin_id, "warehouse_id": body.warehouse_id, "active": True})
        if not product or not location:
            raise HTTPException(400, "Choose an existing product and active bin in this warehouse")
        key = {"product_id": pid, "bin_id": body.bin_id, "warehouse_id": body.warehouse_id}
        old = await db.stock.find_one(key)
        if (old or {}).get("qty", 0) != body.expected_quantity:
            raise HTTPException(409, "Stock changed; refresh and review the quantity")
        if body.quantity == body.expected_quantity:
            return {"ok": True, "quantity": body.quantity, "changed": False}
        if old:
            result = await db.stock.update_one({**key, "qty": body.expected_quantity, "$expr": {"$lte": [{"$ifNull": ["$transfer_reserved", 0]}, body.quantity]}}, {"$set": {"qty": body.quantity, "removed": False}})
            if not result.modified_count:
                raise HTTPException(409, "Stock changed; refresh and retry")
        else:
            try:
                await db.stock.insert_one({**key, "id": nid(), "qty": body.quantity})
            except DuplicateKeyError:
                raise HTTPException(409, "Stock changed; refresh and retry")
        movement = {"id": nid(), "at": iso(), "type": "internal_correction", **key, "bin_code": location["code"], "sku": product["sku"], "product_name": product["name"], "delta": body.quantity - body.expected_quantity, "ref": {"type": "stock_correction"}, "user_name": user["name"], "note": body.reason.strip()}
        await db.movements.insert_one(movement)
        await audit(user, "stock.correct", "product", pid, {"bin_id": body.bin_id, "before": body.expected_quantity, "after": body.quantity, "reason": body.reason.strip()})
        return {"ok": True, "quantity": body.quantity, "changed": True}

    @api.get("/export/workbook")
    async def export_workbook(warehouse_id: WarehouseId | None = None, kind: Literal["combined", "stock", "equipment", "tool"] = "combined", user=Depends(roles("admin", "manager"))):
        wh = scope_wh(user, warehouse_id)
        query = {"warehouse_id": wh} if wh else {}
        async def rows(collection, filt):
            data = await collection.find(filt, {"_id": 0}).to_list(5001)
            if len(data) > 5000:
                raise HTTPException(413, "Export exceeds 5,000 records; choose a single warehouse or use a managed migration")
            return data
        equipment, loans, stock, products, movements, tools, holdings = [], [], [], [], [], [], []
        trackers, handovers = [], []
        bins = await rows(db.bins, query)
        if kind == "tool":
            tools = await rows(db.tools, {"archived": {"$ne": True}})
            stock = await rows(db.tool_stock, query)
            holdings = (await allocation_report(db, user, "tool", wh, iso))["rows"]
        if kind in ("stock", "combined"):
            stock = visible_stock(await rows(db.stock, query))
            products = await rows(db.products, {"archived": {"$ne": True}})
            movements = await rows(db.movements, query)
        if kind in ("equipment", "combined"):
            equipment = await rows(db.equipment, query)
            loans = await rows(db.equipment_loans, query)
            loans.sort(key=lambda l: l.get("checkout_at") or l.get("confirmed_at") or "", reverse=True)
            linked = await EquipmentHandover(db).list(wh, size=5001)
            if linked["total"] > 5000:
                raise HTTPException(413, "Too many handover records; choose a warehouse")
            recent = await latest_loans(db, [e["id"] for e in equipment])
            trackers = [{**e, **tracker_row(e, recent.get(e["id"]), iso())} for e in equipment if e.get("loan_tracker") or e.get("registry_events") or e.get("attached_to") or e["id"] in recent]
            handovers = linked["items"]
        try:
            content = build_workbook(equipment, loans, products, stock, bins, movements, iso(), trackers=trackers, handovers=handovers, kind=kind, tools=tools, holdings=holdings)
        except ValueError as exc:
            raise HTTPException(413, str(exc))
        await audit(user, "workbook.export", "export", nid(), {"kind": kind, "warehouse_id": wh, "equipment_count": len(equipment), "loan_count": len(loans)})
        return Response(content, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": f'attachment; filename="sis-companion-{kind}.xlsx"', "Cache-Control": "no-store"})
