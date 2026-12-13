"""Permission-scoped orchestration for the rig usage report."""
from datetime import datetime, time, timezone
from fastapi import HTTPException
from .period import BRISBANE, period_window
from .repository import MongoUsageRepository, UsageReader
from .summary import summarise_usage

class UsageReport:
    def __init__(self, db, scope_wh, repository: UsageReader | None = None):
        self.scope_wh = scope_wh
        self.repository = repository if repository is not None else MongoUsageRepository(db)

    async def build(self, user, period, anchor, warehouse=None, product_id=None, rig_id=None):
        warehouse = self.scope_wh(user, warehouse)
        start, end = period_window(period, anchor)
        lower = datetime.combine(start, time.min, BRISBANE).astimezone(timezone.utc)
        upper = datetime.combine(end, time.min, BRISBANE).astimezone(timezone.utc)
        raw = await self.repository.activity(warehouse, lower, upper, period)
        if len(raw) > 20000:
            raise HTTPException(422, "This period has too much detail. Choose a shorter period or a warehouse")
        rigs, equipment, products = await self.repository.references(raw)
        return summarise_usage(raw, rigs, equipment, products, period=period, start=start, end=end, warehouse=warehouse, product_id=product_id, rig_id=rig_id)
