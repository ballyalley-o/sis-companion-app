from warehouse import WarehouseId
from datetime import date, datetime
from typing import Literal
from fastapi import Depends, Query, HTTPException
from .report import UsageReport
from .period import BRISBANE


def register_usage(api, db, roles, scope_wh):
    report = UsageReport(db, scope_wh)

    @api.get('/reports/rig-usage')
    async def rig_usage(period: Literal['week', 'month', 'year'] = 'month', anchor: date | None = None,
                        warehouse_id: WarehouseId | None = None,
                        product_id: str | None = Query(None, max_length=100), rig_id: str | None = Query(None, max_length=200),
                        user=Depends(roles('manager', 'admin'))):
        if anchor and not 1900 <= anchor.year <= 2100:
            raise HTTPException(422, 'Choose a reporting date between 1900 and 2100')
        return await report.build(user, period, anchor or datetime.now(BRISBANE).date(), warehouse_id, product_id, rig_id)
