"""Admin-managed optional modules; existing records are never deleted."""
import re
from email_verification import configured
from fastapi import Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator
from pymongo.errors import DuplicateKeyError

DEFAULT_FLAGS = {'zoho_purchase_orders': True, 'stocktake': True, 'rig_kits': True,
                 'add_product': True, 'add_tool': True, 'add_equipment': True,
                 'new_order': True, 'email_verification': False}
CREATE = {'/api/products':'add_product', '/api/tools':'add_tool',
          '/api/equipment':'add_equipment', '/api/orders':'new_order'}
KEY = 'app_features'

async def read_features(db):
    saved = await db.system_settings.find_one({'_id': KEY}, {'_id': 0})
    return {'revision': (saved or {}).get('revision', 0), 'flags': {**DEFAULT_FLAGS, **(saved or {}).get('flags', {})}}

class FeatureIn(BaseModel):
    model_config = ConfigDict(extra='forbid')
    expected_revision: int = Field(ge=0)
    flags: dict[str, StrictBool]
    @field_validator('flags')
    @classmethod
    def known(cls, value):
        if set(value) != set(DEFAULT_FLAGS):
            raise ValueError('Provide all supported feature switches; unknown switches are not allowed')
        return value

async def save_features(db, body, user, audit, iso):
    # This is administration, not operational access (Administrator 2 is excluded).
    if user['role'] != 'admin':
        raise HTTPException(403, 'Only an administrator can manage app features')
    if body.flags['email_verification'] and not configured():
        raise HTTPException(422, 'Configure RESEND_API_KEY and VERIFICATION_FROM on the backend first.')
    doc = {'revision': body.expected_revision + 1, 'flags': body.flags, 'updated_by': user['id'], 'updated_at': iso()}
    try:
        if body.expected_revision == 0:
            await db.system_settings.insert_one({'_id': KEY, **doc})
        else:
            result = await db.system_settings.update_one({'_id': KEY, 'revision': body.expected_revision}, {'$set': doc})
            if not result.modified_count:
                raise HTTPException(409, 'Feature settings changed. Reload before saving.')
    except DuplicateKeyError:
        raise HTTPException(409, 'Feature settings changed. Reload before saving.')
    await audit(user, 'feature.update', 'settings', KEY, {'revision': doc['revision'], 'flags': body.flags})
    return {'revision': doc['revision'], 'flags': doc['flags']}

def feature_for_path(path):
    if path == '/api/purchase-orders' or path.startswith('/api/purchase-orders/') or re.fullmatch(r'/api/requests/[^/]+/purchase/link', path):
        return 'zoho_purchase_orders'
    for prefix, feature in [('/api/counts', 'stocktake'), ('/api/kits', 'rig_kits')]:
        if path == prefix or path.startswith(prefix + '/'):
            return feature
    return None

def register_feature_setting(api, db, current_user, roles, audit, iso):
    @api.get('/admin/backup')
    def backup(user=Depends(roles('admin'))):
        if user['role'] != 'admin':
            raise HTTPException(403, 'Administrator required')
        import os
        import requests
        token = os.getenv('BACKUP_ACTIONS_READ_TOKEN')
        if not token:
            return {'connected': False, 'runs': []}
        try:
            result = requests.get('https://api.github.com/repos/ballyalley-o/sis-companion-app/actions/workflows/backup.yml/runs',
                params={'per_page': 10}, headers={'Authorization': 'Bearer ' + token}, timeout=8)
            result.raise_for_status()
            return {'connected': True, 'runs': [
                {**{key: row[key] for key in ('id','created_at','status','conclusion','event')},
                 'operation': {'SIS · backup': 'Backup', 'SIS · initialize': 'Initialize', 'SIS · check': 'Integrity check'}.get(row.get('display_title'), 'Workflow')}
                for row in result.json()['workflow_runs']]}
        except (requests.RequestException, KeyError):
            raise HTTPException(503, 'Cannot read backup history. Check Actions read access.')

    @api.get('/feature-settings')
    async def get(user=Depends(current_user)):
        return await read_features(db)
    @api.put('/feature-settings')
    async def put(body: FeatureIn, user=Depends(roles('admin'))):
        return await save_features(db, body, user, audit, iso)


async def feature_response(db, request, current_user):
    path = request.url.path.rstrip('/')
    feature = CREATE.get(path) if request.method == 'POST' else None
    feature = feature or feature_for_path(path)
    if not feature or request.method == 'OPTIONS':
        return None
    settings = await read_features(db)
    if settings['flags'][feature]:
        return None
    try:
        await current_user(request)
    except HTTPException as error:
        return JSONResponse({'detail': error.detail}, status_code=error.status_code)
    return JSONResponse({'detail': 'This feature is disabled by your administrator', 'feature': feature}, status_code=403)
