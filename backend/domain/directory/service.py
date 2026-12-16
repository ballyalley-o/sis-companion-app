from warehouse import WarehouseId
"""Stable department names with editable search aliases; built-ins stay compatible."""
from account_policy import DEPARTMENTS
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from search_terms import clean_terms

class DepartmentIn(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=80)
    nicknames: list[str] = Field(default_factory=list, max_length=20)

    @field_validator('nicknames')
    @classmethod
    def aliases(cls, values):
        return clean_terms(values)

async def department_records(db):
    saved = await db.departments.find({}, {'_id': 0}).to_list(500)
    by_name = {row['name'].casefold(): row for row in saved}
    for name in DEPARTMENTS:
        by_name.setdefault(name.casefold(), {'name': name, 'nicknames': [], 'builtin': True})
    return sorted(by_name.values(), key=lambda row: row['name'].casefold())

async def department_names(db):
    return [row['name'] for row in await department_records(db)]

class LocationPreferenceIn(BaseModel):
    warehouse_id: WarehouseId
    bin_id: str = Field(min_length=1, max_length=200)

def register_directory(api, db, current_user, roles, audit, iso, ensure_wh_access):
    @api.get('/department')
    async def departments(user=Depends(current_user)):
        return await department_records(db)

    @api.post('/department')
    async def save_department(body: DepartmentIn, user=Depends(roles('admin'))):
        key = body.name.casefold()
        existing = next((row for row in await department_records(db) if row['name'].casefold() == key), None)
        name = existing['name'] if existing else body.name
        await db.departments.update_one({'_id': key}, {'$set': {'name': name, 'nicknames': body.nicknames, 'updated_at': iso(), 'updated_by': user['id']}}, upsert=True)
        await audit(user, 'department.save', 'department', name, {'nicknames': body.nicknames})
        return {'name': name, 'nicknames': body.nicknames}

    @api.get('/location-preference')
    async def location_preference(warehouse_id: str, user=Depends(current_user)):
        ensure_wh_access(user, warehouse_id)
        row = await db.location_preferences.find_one({'_id': f"{user['id']}:{warehouse_id}"})
        if not row:
            return None
        return await db.bins.find_one({'id': row['bin_id'], 'warehouse_id': warehouse_id, 'active': True}, {'_id': 0, 'id': 1, 'code': 1, 'warehouse_id': 1})

    @api.put('/location-preference')
    async def remember_location(body: LocationPreferenceIn, user=Depends(current_user)):
        ensure_wh_access(user, body.warehouse_id)
        if not await db.bins.find_one({'id': body.bin_id, 'warehouse_id': body.warehouse_id, 'active': True}):
            raise HTTPException(422, 'Choose an active location in this warehouse')
        await db.location_preferences.update_one({'_id': f"{user['id']}:{body.warehouse_id}"}, {'$set': {**body.model_dump(), 'updated_at': iso()}}, upsert=True)
        return {'ok': True}
