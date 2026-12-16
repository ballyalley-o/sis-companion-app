from warehouse import WarehouseId
"""Warehouse HTTP routes: authentication, scope and service delegation."""

from typing import Literal
from fastapi import Depends
from .repository import read_layout
from .schema import LayoutIn, LayoutSetup
from .service import WarehouseLayout
from .plan import build_setup_plan


def register_warehouse_layout(api, db, current_user, roles, ensure_wh_access, audit, iso, nid):
    service = WarehouseLayout(db, audit, iso, nid)

    @api.get("/warehouse-layout/{warehouse}")
    async def get(warehouse: WarehouseId, user=Depends(current_user)):
        ensure_wh_access(user, warehouse)
        return await read_layout(db, warehouse)

    @api.post("/warehouse-layout/{warehouse}/setup")
    async def setup(
        warehouse: WarehouseId, body: LayoutSetup, user=Depends(roles("admin"))
    ):
        ensure_wh_access(user, warehouse)
        current = await read_layout(db, warehouse)
        return await service.apply(warehouse, build_setup_plan(current, warehouse, body), user)

    @api.put("/warehouse-layout/{warehouse}")
    async def save(
        warehouse: WarehouseId, body: LayoutIn, user=Depends(roles("admin"))
    ):
        ensure_wh_access(user, warehouse)
        return await service.apply(warehouse, body, user)
