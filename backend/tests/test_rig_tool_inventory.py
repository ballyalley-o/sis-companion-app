"""Tool movements use a disposable local database, never app/deployment data."""
import asyncio
from uuid import uuid4
from unittest.mock import patch
from tests.test_rig_contents import RigContentsTest

class ToolInventoryTest(RigContentsTest):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        from domain.tool.route import register_tools
        from fastapi import APIRouter, Depends, HTTPException
        from account_policy import role_allowed
        import hashlib
        await self.db.tools.insert_one({'id':'t','code':'TOOL01','name':'Shovel','unit':'ea','warehouse_id':'QLD','minimum_quantity':2})
        key=hashlib.sha256(b't:QLD:b').hexdigest()
        await self.db.tool_stock.insert_one({'_id':key,'id':'stock','tool_id':'t','bin_id':'b','warehouse_id':'QLD','qty':10})
        async def current(): return self.actor
        def roles(*allowed):
            async def check(user=Depends(current)):
                if not role_allowed(user['role'],allowed): raise HTTPException(403)
                return user
            return check
        def access(user,warehouse):
            if user['role']=='manager' and user.get('warehouse_id')!=warehouse: raise HTTPException(403)
        router=APIRouter(prefix='/api')
        register_tools(router,self.db,current,roles,access,self.iso)
        self.client._transport.app.include_router(router)

    def movement(self, action='allocate', quantity=4, ref=None):
        return {'tool_id':'t','bin_id':'b','action':action,'quantity':quantity,'note':'Tools complete and checked','client_ref':ref or uuid4().hex,'confirm':True}

    async def post(self, body):
        return await self.client.post('/api/rig-accounts/r21/tools/movement',json=body)

    async def test_allocate_partial_return_totals_and_retry(self):
        body=self.movement()
        for _ in range(2): self.assertEqual((await self.post(body)).status_code,200)
        summary=(await self.client.get('/api/rig-accounts/r21/tools')).json()
        row=summary['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity'],row['total_quantity']),(6,4,10))
        self.assertEqual(len(summary['history']),1)
        returned=self.movement('return',2)
        for _ in range(2): self.assertEqual((await self.post(returned)).status_code,200)
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity'],row['total_quantity']),(8,2,10))
        self.assertEqual((await self.post(self.movement('return',3))).status_code,409)
        self.assertEqual(await self.db.tool_movements.count_documents({}),2)
        self.assertEqual((await self.post({**body,'quantity':1})).status_code,409)

    async def test_concurrency_and_reservations(self):
        await self.db.tool_stock.update_one({'id':'stock'},{'$set':{'transfer_reserved':3}})
        result=await asyncio.gather(*(self.post(self.movement(quantity=5)) for _ in range(2)))
        self.assertEqual(sorted(r.status_code for r in result),[200,409])
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['available_quantity'],row['total_quantity']),(5,2,10))

    async def test_no_cross_rig_return_or_state_access(self):
        await self.post(self.movement())
        await self.db.rigs.insert_one({'id':'other','number':'RIG-20','warehouse_id':'QLD'})
        response=await self.client.post('/api/rig-accounts/other/tools/movement',json=self.movement('return',1))
        self.assertEqual(response.status_code,409)
        self.actor.update(role='manager',warehouse_id='NSW')
        self.assertEqual((await self.post(self.movement())).status_code,403)
        self.assertEqual((await self.client.get('/api/rig-accounts/r21/tools')).status_code,403)
        self.actor.update(role='driller',warehouse_id='QLD',rig_id='r21',rig_ids=['r21'])
        self.assertEqual((await self.client.get('/api/rig-accounts/r21/tools')).status_code,200)
        self.assertEqual((await self.post(self.movement())).status_code,403)

    async def test_history_failure_retry_does_not_double_move(self):
        body=self.movement()
        collection_type=type(self.db.tool_movements)
        original=collection_type.update_one
        async def fail_history(collection,*args,**kwargs):
            if collection.name=='tool_movements': raise RuntimeError('interrupted')
            return await original(collection,*args,**kwargs)
        with patch.object(collection_type,'update_one',fail_history):
            with self.assertRaises(RuntimeError): await self.post(body)
        self.assertEqual((await self.db.tool_stock.find_one({'id':'stock'}))['qty'],6)
        recovered=(await self.client.get('/api/rig-accounts/r21/tools')).json()
        self.assertEqual(len(recovered['history']),1)
        self.assertEqual((await self.post(body)).status_code,200)
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity']),(6,4))
        self.assertEqual(await self.db.tool_movements.count_documents({}),1)

    async def test_invalid_input_and_inactive_source(self):
        for changes in ({'quantity':0},{'quantity':-1},{'confirm':False},{'note':''}):
            self.assertEqual((await self.post({**self.movement(),**changes})).status_code,422)
        await self.db.bins.update_one({'id':'b'},{'$set':{'active':False}})
        self.assertEqual((await self.post(self.movement())).status_code,422)

    async def test_other_rig_holdings_and_archive_blocker(self):
        await self.post(self.movement(quantity=10))
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],10)
        self.assertEqual(await self.db.movements.count_documents({}),0)
        await self.post(self.movement('return',6))
        await self.db.rigs.insert_one({'id':'other','number':'RIG-20','warehouse_id':'QLD'})
        response=await self.client.post('/api/rig-accounts/other/tools/movement',json=self.movement(quantity=2))
        self.assertEqual(response.status_code,200)
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity'],row['all_rig_quantity'],row['total_quantity']),(4,4,6,10))

    async def test_concurrent_return_cannot_exceed_holding(self):
        body=self.movement()
        responses=await asyncio.gather(self.post(body),self.post(body))
        self.assertEqual([r.status_code for r in responses],[200,200])
        result=await asyncio.gather(*(self.post(self.movement('return',3)) for _ in range(2)))
        self.assertEqual(sorted(r.status_code for r in result),[200,409])
        row=(await self.client.get('/api/rig-accounts/r21/tools')).json()['items'][0]
        self.assertEqual((row['warehouse_quantity'],row['rig_quantity'],row['total_quantity']),(9,1,10))

    async def test_tool_catalogue_is_separate_and_counts_preserve_holdings(self):
        body={'code':'pk-gen-spn-002','name':'Spanner','unit':'ea','minimum_quantity':2,'warehouse_id':'QLD','bin_id':'b','quantity':5,'client_ref':uuid4().hex}
        first=await self.client.post('/api/tools',json=body)
        self.assertEqual(first.status_code,200,first.text)
        tid=first.json()['id']
        self.assertEqual((await self.client.post('/api/tools',json=body)).json()['id'],tid)
        self.assertEqual((await self.client.post('/api/tools',json={**body,'client_ref':uuid4().hex})).status_code,409)
        self.assertEqual(await self.db.products.count_documents({}),1)
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],10)
        self.assertEqual(await self.db.tool_stock.count_documents({'tool_id':tid}),1)
        await self.post(self.movement())
        count={'warehouse_id':'QLD','bin_id':'b','quantity':9,'expected_quantity':6,'note':'Received three new tools','client_ref':uuid4().hex}
        for _ in range(2): self.assertEqual((await self.client.post('/api/tools/t/count',json=count)).status_code,200)
        result=(await self.client.get('/api/tools?warehouse_id=QLD')).json()
        item=next(i for i in result['items'] if i['tool_id']=='t')
        self.assertEqual((item['warehouse_quantity'],item['all_rig_quantity'],item['total_quantity']),(9,4,13))
        self.assertEqual((await self.client.post('/api/tools/t/count',json={**count,'client_ref':uuid4().hex})).status_code,409)
        self.assertEqual((await self.post({**self.movement(),'tool_id':'p'})).status_code,422)
        self.actor.update(role='driller',warehouse_id='QLD',rig_id='r21',rig_ids=['r21'])
        self.assertEqual((await self.client.post('/api/tools',json={**body,'code':'NEW'})).status_code,403)
        self.assertEqual((await self.client.get('/api/tools?warehouse_id=NSW')).status_code,403)

    async def test_tool_storage_occupancy_and_bin_protection(self):
        import server
        from bin_content import bin_content_counts
        from fastapi import HTTPException
        await self.db.stock.update_one({'id':'stock'},{'$set':{'qty':0}})
        bin_=await self.db.bins.find_one({'id':'b'})
        counts=await bin_content_counts(self.db,[bin_])
        self.assertEqual((counts['b']['tool_count'],counts['b']['content_count']),(1,1))
        with patch.object(server,'db',self.db):
            detail=await server.get_bin('b',self.actor)
            self.assertEqual(detail['tools'][0]['tool_id'],'t')
            self.assertEqual(detail['tools'][0]['quantity'],10)
            self.assertEqual(detail['items'],[])
        await self.post(self.movement(quantity=10))
        counts=await bin_content_counts(self.db,[bin_])
        self.assertEqual(counts['b']['content_count'],0)
        with patch.object(server,'db',self.db):
            with self.assertRaises(HTTPException) as error:
                await server.archive_bin('b',server.BinArchiveIn(expected_code=bin_['code'],warehouse_id='QLD',reason='Storage change'),self.actor)
            self.assertEqual(error.exception.status_code,409)

    async def test_tool_catalogue_shared_across_separate_warehouse_balances(self):
        await self.db.bins.insert_one({'id':'nsw','code':'YARD','warehouse_id':'NSW','active':True})
        body={'warehouse_id':'NSW','bin_id':'nsw','quantity':3,'expected_quantity':0,'note':'Opening NSW tool balance','client_ref':uuid4().hex}
        response=await self.client.post('/api/tools/t/count',json=body)
        self.assertEqual(response.status_code,200,response.text)
        nsw=(await self.client.get('/api/tools?warehouse_id=NSW')).json()['items'][0]
        qld=(await self.client.get('/api/tools?warehouse_id=QLD')).json()['items'][0]
        self.assertEqual((nsw['total_quantity'],qld['total_quantity']),(3,10))
        self.assertEqual((await self.db.stock.find_one({'id':'stock'}))['qty'],10)

    async def test_edit_tool_catalogue_preserves_quantities_and_history(self):
        await self.db.tools.create_index('code', unique=True)
        await self.post(self.movement())
        before_stock = await self.db.tool_stock.find({}).to_list(None)
        before_history = await self.db.tool_movements.find({}).to_list(None)
        original = await self.db.tools.find_one({'id':'t'})
        body = {'name':'Shovel','code':' pk-gen-shv-001 ','code_reason':'New standard','unit':' m ','category':'Measuring','minimum_quantity':3.5}
        response = await self.client.put('/api/tools/t',json=body)
        self.assertEqual(response.status_code,200,response.text)
        updated = await self.db.tools.find_one({'id':'t'})
        self.assertEqual((updated['code'],updated['unit'],updated['category'],updated['minimum_quantity']),('PK-GEN-SHV-001','m','Measuring',3.5))
        self.assertEqual(updated['_id'],original['_id'])
        self.assertEqual(await self.db.tool_stock.find({}).to_list(None),before_stock)
        self.assertEqual(await self.db.tool_movements.find({}).to_list(None),before_history)
        await self.db.tools.insert_one({'id':'other','code':'PK-GEN-SHV-002'})
        response = await self.client.put('/api/tools/t',json={**body,'code':'pk-gen-shv-002'})
        self.assertEqual(response.status_code,409,response.text)
        for invalid in ({'code':' '},{'unit':''},{'minimum_quantity':-1},{'unit':None}):
            response = await self.client.put('/api/tools/t',json={**body,**invalid})
            self.assertEqual(response.status_code,422,response.text)
        # Older clients can still edit metadata without sending code/unit.
        response = await self.client.put('/api/tools/t',json={'name':'Updated shovel','category':'General','minimum_quantity':0})
        self.assertEqual(response.status_code,200,response.text)
        updated = await self.db.tools.find_one({'id':'t'})
        self.assertEqual((updated['code'],updated['unit']),('PK-GEN-SHV-001','m'))
        self.actor.update(role='driller',warehouse_id='QLD',rig_id='r21')
        self.assertEqual((await self.client.put('/api/tools/t',json=body)).status_code,403)

    async def test_delete_tool_requires_admin_confirmation_and_zero_balances(self):
        payload={'code':'TOOL01','confirm':True}
        self.actor.update(role='manager')
        self.assertEqual((await self.client.request('DELETE','/api/tools/t',json=payload)).status_code,403)
        self.actor.update(role='admin')
        self.assertEqual((await self.client.request('DELETE','/api/tools/t',json={**payload,'confirm':False})).status_code,422)
        self.assertEqual((await self.client.request('DELETE','/api/tools/t',json={**payload,'code':'OLD'})).status_code,409)
        self.assertEqual((await self.client.request('DELETE','/api/tools/t',json=payload)).status_code,409)
        await self.db.tool_stock.update_many({'tool_id':'t'},{'$set':{'qty':0,'rig_tool_holdings':{'rig':1}}})
        self.assertEqual((await self.client.request('DELETE','/api/tools/t',json=payload)).status_code,409)
        await self.db.tool_stock.update_many({'tool_id':'t'},{'$set':{'rig_tool_holdings':{}}})
        self.assertEqual((await self.client.request('DELETE','/api/tools/t',json=payload)).status_code,200)
        self.assertTrue((await self.db.tools.find_one({'id':'t'}))['archived'])
        inventory=(await self.client.get('/api/tools?warehouse_id=QLD')).json()
        self.assertNotIn('t',[item['tool_id'] for item in inventory['items']])
        rig=(await self.client.get('/api/rig-accounts/r21/tools')).json()
        self.assertNotIn('t',[item['tool_id'] for item in rig['items']])
        self.assertEqual(await self.db.tool_stock.count_documents({'tool_id':'t'}),1)

    async def test_correct_rig_quantity_retry_concurrency_and_history(self):
        await self.post(self.movement(quantity=7))
        body={'tool_id':'t','bin_id':'b','expected_quantity':7,'quantity':2,'note':'Correct mistaken entry','client_ref':uuid4().hex,'confirm':True}
        for _ in range(2):
            response=await self.client.post('/api/rig-accounts/r21/tools/correction',json=body)
            self.assertEqual(response.status_code,200,response.text)
        stock=await self.db.tool_stock.find_one({'tool_id':'t','bin_id':'b'})
        self.assertEqual(stock['qty'],8)
        self.assertEqual(await self.db.tool_movements.count_documents({'type':'rig_tool_correction'}),1)
        self.assertEqual(await self.db.tool_movements.count_documents({'type':'rig_tool_allocate'}),1)
        stale=await self.client.post('/api/rig-accounts/r21/tools/correction',json={**body,'client_ref':uuid4().hex})
        self.assertEqual(stale.status_code,409)
        await self.post({**self.movement(quantity=7),'source':'existing','bin_id':''})
        existing={**body,'bin_id':'','quantity':3,'client_ref':uuid4().hex}
        self.assertEqual((await self.client.post('/api/rig-accounts/r21/tools/correction',json=existing)).status_code,200)
        self.assertEqual((await self.db.tool_stock.find_one({'tool_id':'t','bin_id':'b'}))['qty'],8)
        self.actor.update(role='driller',warehouse_id='QLD',rig_id='r21')
        self.assertEqual((await self.client.post('/api/rig-accounts/r21/tools/correction',json=body)).status_code,403)
