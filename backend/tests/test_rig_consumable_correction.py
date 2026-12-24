import asyncio
from uuid import uuid4
from tests.test_rig_consumable import RigConsumableTest
from domain.rig.consumable_correction import WAREHOUSE_HISTORY

class ConsumableCorrectionTest(RigConsumableTest):
    def correction(self, expected, quantity, **kwargs):
        return {'product_id':'p','source':'existing','bin_id':'','expected_quantity':expected,'quantity':quantity,'note':'Physical rig count correction','confirm':True,'client_ref':uuid4().hex,**kwargs}

    async def correct(self, body):
        return await self.client.post('/api/rig-accounts/r21/consumables/correction',json=body)

    async def test_zero_stays_editable_and_remove_preserves_history(self):
        await self.post(self.movement(quantity=3,source='existing'))
        await self.post(self.movement('use',3,'existing'))
        result=await self.summary()
        self.assertEqual(result['items'][0]['quantity'],0)
        body=self.correction(0,2)
        for _ in range(2):
            response=await self.correct(body)
            self.assertEqual(response.status_code,200,response.text)
        self.assertEqual((await self.summary())['items'][0]['quantity'],2)
        self.assertEqual((await self.correct({**body,'quantity':5})).status_code,409)
        response=await self.correct(self.correction(2,0,remove=True))
        self.assertEqual(response.status_code,200,response.text)
        result=await self.summary()
        self.assertEqual(result['items'],[])
        self.assertEqual(len(result['history']),4)
        self.assertEqual(await self.stock(),10)
        self.assertEqual(await self.db.movements.count_documents(WAREHOUSE_HISTORY),0)
        await self.post(self.movement(quantity=1,source='existing'))
        self.assertEqual((await self.summary())['items'][0]['quantity'],1)

    async def test_warehouse_source_correction_only_changes_rig_count(self):
        await self.post(self.movement(quantity=4))
        await self.post(self.movement('use',4))
        self.assertEqual((await self.summary())['items'][0]['quantity'],0)
        body=self.correction(0,2,source='warehouse',bin_id='b')
        self.assertEqual((await self.correct(body)).status_code,200)
        self.assertEqual(await self.stock(),6)
        self.assertEqual(await self.db.movements.count_documents(WAREHOUSE_HISTORY),1)
        self.assertEqual((await self.correct(self.correction(0,3,source='warehouse',bin_id='b'))).status_code,409)
        self.assertEqual((await self.summary())['items'][0]['quantity'],2)

    async def test_concurrent_correction_and_role_guards(self):
        await self.post(self.movement(quantity=3,source='existing'))
        responses=await asyncio.gather(self.correct(self.correction(3,5)),self.correct(self.correction(3,7)))
        self.assertEqual(sorted(row.status_code for row in responses),[200,409])
        self.actor.update(role='driller',warehouse_id='QLD',rig_ids=['r21'],rig_id='r21')
        self.assertEqual((await self.correct(self.correction(5,0,remove=True))).status_code,403)
        self.actor.update(role='manager',warehouse_id='NSW')
        self.assertEqual((await self.correct(self.correction(5,0,remove=True))).status_code,403)

    async def test_combined_report_is_rig_scoped_and_saved(self):
        import hashlib
        held=hashlib.sha256(b'r21').hexdigest()
        await self.post(self.movement(quantity=3,source='existing'))
        await self.db.tools.insert_one({'id':'t','name':'Spanner','code':'T1','unit':'ea'})
        await self.db.tool_stock.insert_one({'tool_id':'t','warehouse_id':'QLD','qty':40,'rig_tool_holdings':{held:2}})
        await self.db.equipment.insert_one({'id':'e','code':'E1','name':'Trailer','serial_number':'VIN1','allocation':{'kind':'rig','rig_id':'r21'}})
        response=await self.client.get('/api/rig-allocation-report?kind=all&rig_id=r21')
        self.assertEqual(response.status_code,200,response.text)
        rows=response.json()['rows']
        self.assertEqual({row['item_kind'] for row in rows},{'tool','product','equipment'})
        self.assertEqual({row['rig_id'] for row in rows},{'r21'})
        self.assertEqual({row['item_kind']:row['quantity'] for row in rows},{'tool':2,'product':3,'equipment':1})
        body={'kind':'all','rig_id':'r21','item_ids':[row['item_kind']+':'+row['item_id'] for row in rows],'client_ref':uuid4().hex}
        saved=await self.client.post('/api/rig-allocation-report/history',json=body)
        self.assertEqual(saved.status_code,200,saved.text)
        await self.post(self.movement('use',1,'existing'))
        snapshot=await self.client.get('/api/rig-allocation-report/history/'+saved.json()['id'])
        self.assertEqual(snapshot.json()['rows'],rows)
        self.assertEqual((await self.client.get('/api/rig-allocation-report?kind=all')).status_code,422)
        self.actor.update(role='manager',warehouse_id='NSW')
        self.assertEqual((await self.client.get('/api/rig-allocation-report?kind=all&rig_id=r21')).status_code,404)
        self.assertEqual((await self.client.get('/api/rig-allocation-report/history/'+saved.json()['id'])).status_code,404)

    async def test_interrupted_correction_retry_and_validation(self):
        from unittest.mock import patch
        await self.post(self.movement(quantity=3,source='existing'))
        body=self.correction(3,1)
        original=type(self.db.movements).update_one
        async def fail_event(collection,*args,**kwargs):
            if collection.name=='movements':raise RuntimeError('Interrupted correction response')
            return await original(collection,*args,**kwargs)
        with patch.object(type(self.db.movements),'update_one',fail_event):
            with self.assertRaises(RuntimeError): await self.correct(body)
        self.assertEqual((await self.summary())['items'][0]['quantity'],1)
        for _ in range(2):self.assertEqual((await self.correct(body)).status_code,200)
        self.assertEqual(await self.db.movements.count_documents({'type':'rig_consumable_correction'}),1)
        for changes in ({'quantity':-1},{'confirm':False},{'quantity':2,'remove':True},{'note':'x'},{'bin_id':'b'}):
            self.assertEqual((await self.correct({**self.correction(1,2),**changes})).status_code,422)

    async def test_report_selection_does_not_change_while_scanning_other_holdings(self):
        import hashlib
        a,b=hashlib.sha256(b'r21').hexdigest(),hashlib.sha256(b'r09').hexdigest()
        await self.db.tools.insert_one({'id':'t','code':'T1','name':'Spanner','unit':'ea'})
        await self.db.tool_stock.insert_many([
            {'tool_id':'t','warehouse_id':'QLD','qty':10,'rig_tool_holdings':{a:2}},
            {'tool_id':'t','warehouse_id':'NSW','qty':20,'rig_tool_holdings':{b:3}},
        ])
        report=(await self.client.get('/api/rig-allocation-report?kind=tool')).json()
        self.assertIsNone(report['rig_id'])
        self.assertEqual({row['warehouse_id']:row['quantity'] for row in report['rows'] if row.get('holder_type')=='warehouse'},{'QLD':10,'NSW':20})
        report=(await self.client.get('/api/rig-allocation-report?kind=tool&rig_id=r21')).json()
        self.assertEqual(report['rig_id'],'r21')
        self.assertEqual(report['warehouse_id'],'QLD')
        self.assertEqual([row['rig_id'] for row in report['rows']],['r21'])

    async def test_combined_saved_search_keeps_catalogue_types_separate(self):
        import hashlib
        await self.post(self.movement(quantity=3,source='existing'))
        await self.db.tools.insert_one({'id':'p','code':'T1','name':'PVC tool','unit':'ea'})
        await self.db.tool_stock.insert_one({'tool_id':'p','warehouse_id':'QLD','qty':0,'rig_tool_holdings':{hashlib.sha256(b'r21').hexdigest():2}})
        response=await self.client.post('/api/rig-allocation-report/history',json={'kind':'all','rig_id':'r21','search':'Tool','item_ids':['tool:p'],'client_ref':uuid4().hex})
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual([row['item_kind'] for row in response.json()['rows']],['tool'])
