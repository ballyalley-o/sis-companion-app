"""Operational presets, receipt dates and single-position recovery in disposable Mongo."""
import os,unittest
from uuid import uuid4
from urllib.parse import urlparse
from unittest.mock import AsyncMock,patch
import httpx
from fastapi import FastAPI,APIRouter,Depends,HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from account_policy import role_allowed
from domain.preset.route import register_preset
from domain.warehouse.repair import register_position_repair

class OperationalPresetTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1')
        self.mongo=AsyncIOMotorClient(uri);self.db=self.mongo['test_preset_'+uuid4().hex]
        self.user={'id':'admin','name':'Admin','role':'admin'};self.audit=AsyncMock()
        async def current():return self.user
        def roles(*allowed):
            async def allowed_user(user=Depends(current)):
                if not role_allowed(user['role'],allowed):raise HTTPException(403)
                return user
            return allowed_user
        router=APIRouter(prefix='/api')
        register_preset(router,self.db,current,roles,self.audit,lambda:'2026-12-15T01:00:00Z')
        register_position_repair(router,self.db,roles,self.audit,lambda:'2026-12-15T01:00:00Z',lambda:uuid4().hex)
        self.app=FastAPI();self.app.include_router(router)
        self.client=httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app),base_url='http://test')
        await self.db.operational_presets.create_index('name_key',unique=True)
    async def asyncTearDown(self):
        await self.client.aclose();await self.mongo.drop_database(self.db.name);self.mongo.close()
    async def test_edit_default_addresses_does_not_rewrite_existing_orders(self):
        rows=(await self.client.get('/api/presets?kind=address')).json()['items']
        self.assertEqual(len(rows),2)
        qld=next(row for row in rows if row['id']=='site-qld')
        self.assertIn('57 Unwin St.',qld['address'])
        await self.db.orders.insert_one({'id':'old','pickup_address':qld['address']})
        body={key:qld[key] for key in ('kind','name','address','warehouse_id','active')}
        body.update(address='New warehouse address',expected_version=0)
        response=await self.client.put('/api/presets/site-qld',json=body)
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual((await self.db.orders.find_one({'id':'old'}))['pickup_address'],qld['address'])
        self.assertEqual((await self.client.put('/api/presets/site-qld',json=body)).status_code,409)
        self.assertEqual((await self.client.get('/api/presets?kind=address')).json()['items'][1]['address'],'New warehouse address')
    async def test_supplier_freight_history_duplicates_and_disable(self):
        await self.db.receipts.insert_one({'supplier':'Usual supplier'})
        await self.db.receipts.insert_one({'supplier':['Malformed old supplier']})
        await self.db.warehouse_transfers.insert_one({'freight_company':'Usual freight'})
        self.assertIn('Usual supplier',(await self.client.get('/api/presets?kind=supplier')).json()['suggestions'])
        self.assertIn('Usual freight',(await self.client.get('/api/presets?kind=freight')).json()['suggestions'])
        body={'kind':'supplier','name':'Usual supplier'}
        saved=await self.client.post('/api/presets',json=body)
        self.assertEqual(saved.status_code,200,saved.text)
        self.assertEqual((await self.client.post('/api/presets',json={**body,'name':'usual SUPPLIER'})).status_code,409)
        identity=saved.json()['id']
        response=await self.client.put('/api/presets/'+identity,json={**body,'active':False,'expected_version':1})
        self.assertEqual(response.status_code,200,response.text)
        result=(await self.client.get('/api/presets?kind=supplier')).json()
        self.assertEqual(result['items'],[]);self.assertEqual(result['suggestions'],[])
        self.user['role']='manager'
        self.assertEqual((await self.client.get('/api/presets')).status_code,200)
        self.assertEqual((await self.client.post('/api/presets',json=body)).status_code,403)
        self.assertEqual((await self.client.get('/api/presets?include_inactive=true')).status_code,403)
    async def test_restore_sec4_position_preserves_existing_identity_and_history(self):
        body={'warehouse_id':'QLD','code':'sec4-l1-b6','expected_revision':0,'reason':'Missing configured position','confirm':True}
        response=await self.client.post('/api/bins/restore-position',json=body)
        self.assertEqual(response.status_code,200,response.text)
        row=response.json();self.assertEqual(row['code'],'SEC4-L1-B06')
        self.assertEqual((await self.client.post('/api/bins/restore-position',json=body)).json()['id'],row['id'])
        await self.db.bins.update_one({'id':row['id']},{'$set':{'active':False}})
        await self.db.movements.insert_one({'bin_id':row['id'],'bin_code':'SEC4-L1-B6','delta':1})
        response=await self.client.post('/api/bins/restore-position',json=body)
        self.assertEqual(response.json()['id'],row['id']);self.assertTrue(response.json()['active'])
        self.assertEqual((await self.db.movements.find_one({}))['bin_code'],'SEC4-L1-B6')
        self.assertEqual(await self.db.bins.count_documents({}),1)
        self.assertEqual((await self.client.post('/api/bins/restore-position',json={**body,'code':'SEC4-L1-B01'})).status_code,422)
        self.assertEqual((await self.client.post('/api/bins/restore-position',json={**body,'expected_revision':99})).status_code,409)
        self.user['role']='general_manager'
        self.assertEqual((await self.client.post('/api/bins/restore-position',json=body)).status_code,403)
    async def test_receiving_date_and_ready_order_dashboard_scope(self):
        import server
        async def current():return self.user
        await self.db.products.insert_one({'id':'p','sku':'PVC','name':'PVC','unit':'ea'})
        await self.db.bins.insert_one({'id':'b','code':'SEC4-L1-B06','warehouse_id':'QLD','active':True})
        await self.db.orders.insert_many([{'id':'q','warehouse_id':'QLD','status':'ready','order_number':'SO-1'},{'id':'n','warehouse_id':'NSW','status':'ready','order_number':'SO-2'},{'id':'not-ready','warehouse_id':'QLD','status':'waiting_stock'}])
        server.app.dependency_overrides[server.current_user]=current
        try:
            with patch.object(server,'db',self.db),patch.object(server,'audit',AsyncMock()),patch.object(server,'check_low_stock',AsyncMock()),patch.object(server,'notify',AsyncMock()),patch.object(server,'low_stock_list',AsyncMock(return_value=[])),patch.object(server,'zoho_settings',AsyncMock(return_value={})),patch.object(server,'zoho_adjust',AsyncMock(return_value={'txn_id':'local','mode':'internal'})):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app),base_url='http://test') as client:
                    payload={'warehouse_id':'QLD','received_date':'2026-12-10','supplier':'Usual supplier','items':[{'product_id':'p','bin_id':'b','qty':3}],'client_ref':uuid4().hex}
                    response=await client.post('/api/receipts',json=payload)
                    self.assertEqual(response.status_code,200,response.text)
                    self.assertEqual(response.json()['received_date'],'2026-12-10')
                    self.assertEqual((await self.db.stock.find_one({'bin_id':'b'}))['qty'],3)
                    self.assertEqual((await client.post('/api/receipts',json={**payload,'client_ref':uuid4().hex,'received_date':'2026-99-99'})).status_code,422)
                    dashboard=(await client.get('/api/dashboard')).json()
                    self.assertEqual(dashboard['ready_order_count'],2)
                    self.user.update(role='manager',warehouse_id='QLD')
                    dashboard=(await client.get('/api/dashboard')).json()
                    self.assertEqual([row['id'] for row in dashboard['ready_orders']],['q'])
                    self.user.update(role='driller',rig_id='r1')
                    dashboard=(await client.get('/api/dashboard')).json()
                    self.assertEqual(dashboard['ready_orders'],[])
        finally:server.app.dependency_overrides.clear()

    async def test_purchase_order_receiving_retains_selected_date_on_retry(self):
        import server
        async def current():return self.user
        await self.db.products.insert_one({'id':'p','sku':'PVC','name':'PVC','unit':'ea'})
        await self.db.bins.insert_one({'id':'b','code':'SEC4-L1-B06','warehouse_id':'QLD','active':True})
        await self.db.stock.create_index([('warehouse_id',1),('bin_id',1),('product_id',1)],unique=True)
        order={'id':'po','number':'PO-123','supplier':'Usual supplier','warehouse_id':'QLD','lines':[{'line_id':'line','whole_units':True,'product_id':'p','remaining_qty':10,'sku':'PVC','name':'PVC'}]}
        server.app.dependency_overrides[server.current_user]=current
        try:
            with patch.object(server,'db',self.db),patch.object(server,'_purchase_order_detail',AsyncMock(return_value=({'status':'open'},'mock'))),patch.object(server,'_normalize_purchase_order',AsyncMock(return_value=order)):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app),base_url='http://test') as client:
                    body={'warehouse_id':'QLD','received_date':'2026-12-09','client_ref':uuid4().hex,'items':[{'line_id':'line','product_id':'p','bin_id':'b','qty':2}]}
                    for _ in range(2):
                        response=await client.post('/api/purchase-orders/po/receive',json=body)
                        self.assertEqual(response.status_code,200,response.text)
                        self.assertEqual(response.json()['received_date'],'2026-12-09')
                    self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['qty'],2)
        finally:server.app.dependency_overrides.clear()
