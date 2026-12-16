"""Stable inventory warehouse IDs, independent of asset ownership groups or states."""
from typing import Literal
WarehouseId = Literal['QLD', 'NSW', 'TOWNSVILLE']
WAREHOUSE_IDS = ('QLD', 'NSW', 'TOWNSVILLE')
WAREHOUSE_RECORDS = (
    {'id':'QLD', 'code':'QLD', 'name':'Queensland Warehouse', 'location':'Brisbane, QLD', 'state':'QLD', 'zoho_warehouse_id':''},
    {'id':'NSW', 'code':'NSW', 'name':'New South Wales Warehouse', 'location':'NSW', 'state':'NSW', 'zoho_warehouse_id':''},
    {'id':'TOWNSVILLE', 'code':'TOWNSVILLE', 'name':'Townsville Warehouse', 'location':'Townsville, QLD', 'state':'QLD', 'zoho_warehouse_id':''},
)
async def initialize_warehouses(db):
    for record in WAREHOUSE_RECORDS:
        await db.warehouses.update_one({'id':record['id']}, {'$setOnInsert':record}, upsert=True)
