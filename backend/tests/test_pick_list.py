"""Personal worksheet isolation and conflict protection in disposable Mongo."""
import os
import unittest
from uuid import uuid4
from urllib.parse import urlparse
import httpx
from motor.motor_asyncio import AsyncIOMotorClient
from fastapi import FastAPI, APIRouter, HTTPException
from pick_list import register_pick_list

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'), 'Requires local disposable Mongo')
class PickListTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        uri = os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo', 'localhost', '127.0.0.1')
        self.mongo = AsyncIOMotorClient(uri)
        self.db = self.mongo['test_pick_list_' + uuid4().hex]
        self.user = {'id': 'one', 'role': 'driller', 'warehouse_id': 'QLD'}
        async def actor(): return self.user
        def scope(user, warehouse):
            if user['role'] != 'admin' and warehouse != user['warehouse_id']:
                raise HTTPException(403)
            return warehouse
        router = APIRouter()
        register_pick_list(router, self.db, actor, scope)
        app = FastAPI()
        app.include_router(router)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test')
    async def asyncTearDown(self):
        await self.client.aclose()
        assert self.db.name.startswith('test_pick_list_')
        await self.mongo.drop_database(self.db.name)
        self.mongo.close()
    async def test_save_personal_template_no_stock_change_and_version_conflict(self):
        path = '/pick-list-template?warehouse_id=QLD'
        body = {'revision':0, 'lines':[{'name':'Tool', 'quantity':2.5, 'unit':'m', 'note':'Check before use'}]}
        self.assertFalse((await self.client.get(path)).json()['customized'])
        first = await self.client.put(path, json=body)
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(first.json()['revision'], 1)
        self.assertEqual((await self.client.put(path, json=body)).status_code, 409)
        self.assertEqual((await self.client.get(path)).json()['lines'][0]['quantity'], 2.5)
        self.user['id'] = 'two'
        self.assertEqual((await self.client.get(path)).json()['lines'], [])
        self.assertEqual((await self.client.get('/pick-list-template?warehouse_id=NSW')).status_code, 403)
        self.assertEqual(await self.db.stock.count_documents({}), 0)
        self.assertEqual(await self.db.loans.count_documents({}), 0)
    async def test_invalid_lines_cannot_be_saved(self):
        path = '/pick-list-template?warehouse_id=QLD'
        for line in [{'name':' '}, {'name':'Tool','quantity':0}, {'name':'Tool','unit':''}]:
            self.assertEqual((await self.client.put(path,json={'revision':0,'lines':[line]})).status_code,422)
