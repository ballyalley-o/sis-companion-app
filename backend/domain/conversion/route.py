from fastapi import Depends, HTTPException, Query
from .schema import ConversionIn, Kind
from .service import InventoryConversion
from equipment_handover import EquipmentHandover

def register_conversion(api, db, roles, access, iso):
    service = InventoryConversion(db, access, iso)

    @api.post('/inventory-conversion/preview')
    async def preview(body: ConversionIn, user=Depends(roles('admin'))):
        return await service.preview(body, user)

    @api.post('/inventory-conversion')
    async def convert(body: ConversionIn, user=Depends(roles('admin'))):
        return await service.commit(body, user)

    @api.get('/inventory-conversion')
    async def history(kind: Kind, source_id: str, page: int=Query(default=1, ge=1), user=Depends(roles('admin'))):
        query = {'$or': [{'source_kind': kind, 'source_id': source_id}, {'targets': {'$elemMatch': {'kind': kind, 'id': source_id}}}]}
        rows = await db.inventory_conversions.find(query, {'_id': 0, 'request': 0, 'source_snapshot': 0}).sort('at', -1).skip((page - 1) * 20).limit(20).to_list(20)
        return {'items': rows, 'page': page, 'has_more': len(rows) == 20}

    @api.get('/inventory-conversion/{identity}')
    async def detail(identity: str, page: int=Query(default=1, ge=1), user=Depends(roles('admin'))):
        record = await db.inventory_conversions.find_one({'id': identity}, {'_id': 0, 'request': 0})
        if not record:
            raise HTTPException(404, 'Conversion not found')
        access(user, record['source_warehouse'])
        access(user, record['target_warehouse'])
        if record['source_kind'] == 'equipment':
            events = await EquipmentHandover(db).list(equipment_id=record['source_id'], page=page, size=30)
        else:
            collection = 'movements' if record['source_kind'] == 'stock' else 'tool_movements'
            key = 'product_id' if record['source_kind'] == 'stock' else 'tool_id'
            rows = await db[collection].find({key: record['source_id'], 'at': {'$lte': record['at']}}, {'_id': 0}).sort('at', -1).skip((page - 1) * 30).limit(30).to_list(30)
            events = {'items': rows, 'page': page, 'has_more': len(rows) == 30}
        record['prior_conversion_ids'] = record['source_snapshot'].get('conversion_history', [])
        return {**record, 'source_history': events}
