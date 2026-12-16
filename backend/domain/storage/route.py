from warehouse import WarehouseId
from typing import Literal
from fastapi import Depends
from .schema import StorageCreate,StorageMove,StorageEdit
from .service import StorageService

def register_storage(api,db,current_user,roles,ensure_wh_access,audit,iso):
    service=StorageService(db,ensure_wh_access,audit,iso)
    @api.get('/storage')
    async def records(warehouse_id:WarehouseId,rig_id:str|None=None,user=Depends(current_user)):
        return await service.records(user,warehouse_id,rig_id)
    @api.post('/storage')
    async def create(body:StorageCreate,user=Depends(roles('manager','admin'))):
        return await service.create(body,user)
    @api.post('/storage/{identity}/move')
    async def move(identity:str,body:StorageMove,user=Depends(roles('manager','admin'))):
        return await service.move(identity,body,user)

    @api.put('/storage/{identity}')
    async def edit(identity:str,body:StorageEdit,user=Depends(roles('manager','admin'))):
        return await service.edit(identity,body,user)
