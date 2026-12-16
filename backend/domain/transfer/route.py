from domain.product.empty_allocation import empty_source_allocation
from warehouse import WarehouseId, WAREHOUSE_IDS
"""Warehouse transfer commands; each side is controlled by its warehouse staff."""
from typing import Literal
from fastapi import Depends, Query, HTTPException
from .schema import TransferDraft, Receipt, Cancel
from .service import TransferService


def register_warehouse_transfer(api, db, roles, ensure, iso, nid, reserved_qty):
    service = TransferService(db, ensure, iso, nid, reserved_qty)
    staff = roles("manager", "admin")

    @api.get("/stock-transfer/destination-bin")
    async def destination_bins(warehouse_id: WarehouseId, user=Depends(staff)):
        # Source staff may choose a receiving bin, but cannot edit its warehouse.
        if user.get("warehouse_id"):
            service.access(user, user["warehouse_id"])
        else:
            service.access(user, warehouse_id)
        return await db.bins.find({"warehouse_id": warehouse_id, "active": True}, {"_id": 0, "id": 1, "code": 1, "name": 1, "nicknames": 1, "aliases": 1, "location_name": 1}).sort("code", 1).to_list(10000)

    @api.post("/stock-transfer")
    async def create(body: TransferDraft, user=Depends(staff)):
        return await service.create(body, user)

    @api.get("/stock-transfer")
    async def listing(product_id: str | None = None, warehouse_id: str | None = None, page: int = Query(1, ge=1), user=Depends(staff)):
        warehouse = warehouse_id
        if warehouse:
            service.access(user, warehouse)
        else:
            try:
                for known_warehouse in WAREHOUSE_IDS:
                    service.access(user, known_warehouse)
            except HTTPException:
                warehouse = user.get("warehouse_id")
                if not warehouse:
                    raise
                service.access(user, warehouse)
        query = {"product_id": product_id} if product_id else {}
        if warehouse:
            query["$or"] = [{"source_warehouse": warehouse}, {"destination_warehouse": warehouse}]
        total = await db.warehouse_transfers.count_documents(query)
        rows = await db.warehouse_transfers.find(query, {"_id": 0}).sort([("created_at", -1), ("id", -1)]).skip((page - 1) * 30).limit(30).to_list(30)
        return {"items": rows, "total": total, "has_more": page * 30 < total}

    @api.post("/stock-transfer/{identity}/ready")
    async def ready(identity: str, user=Depends(staff)):
        return await service.ready(identity, user)

    @api.post("/stock-transfer/{identity}/dispatch")
    async def dispatch(identity: str, user=Depends(staff)):
        row = await service.dispatch(identity, user)
        return {**row, "empty_source_allocation": await empty_source_allocation(db, row["product_id"], row["source_warehouse"], row["source_bin"])}

    @api.post("/stock-transfer/{identity}/receive")
    async def receive(identity: str, body: Receipt, user=Depends(staff)):
        return await service.receive(identity, body, user)

    @api.post("/stock-transfer/{identity}/cancel")
    async def cancel(identity: str, body: Cancel, user=Depends(staff)):
        return await service.cancel(identity, body, user)

    return service
