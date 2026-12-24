import hashlib
from tests.test_rig_contents import RigContentsTest

class RigAllocationReportTest(RigContentsTest):
    async def test_separate_current_holdings_and_scope(self):
        a=hashlib.sha256(b'r21').hexdigest()
        b=hashlib.sha256(b'r09').hexdigest()
        await self.db.tools.insert_one({'id':'t','code':'T1','name':'Spanner','unit':'ea'})
        await self.db.tool_stock.insert_many([
            {'tool_id':'t','warehouse_id':'QLD','bin_id':'b','qty':50,'rig_tool_holdings':{a:2,'unknown':90}},
            {'tool_id':'t','warehouse_id':'QLD','bin_id':'','qty':0,'rig_tool_holdings':{a:3}},
            {'tool_id':'t','warehouse_id':'NSW','bin_id':'n','qty':1,'rig_tool_holdings':{b:7}},
        ])
        await self.db.stock.update_one({'id':'stock'},{'$set':{'rig_consumable_holdings':{a:2}}})
        await self.db.rig_consumable_opening.insert_one({'rig_id':'r21','product_id':'p','quantity':3,'warehouse_id':'QLD'})
        await self.db.movements.insert_one({'rig_id':'r21','product_id':'p','delta':-999,'type':'take'})
        await self.db.equipment.insert_one({'id':'e','code':'EQ1','name':'Trailer','allocation':{'kind':'rig','rig_id':'r21'}})
        await self.db.equipment_loans.insert_many([{'equipment_id':'e','rig_id':'r09','status':'out','checkout_at':'2026-12-24'},{'equipment_id':'e','rig_id':'r21','status':'returned'}])
        tool=(await self.client.get('/api/rig-allocation-report?kind=tool')).json()
        self.assertEqual({row['rig_id']:row['quantity'] for row in tool['rows'] if row.get('holder_type')!='warehouse'},{'r21':5,'r09':7})
        product=(await self.client.get('/api/rig-allocation-report?kind=product')).json()
        self.assertEqual(len(product['rows']),2)
        self.assertEqual(next(row['quantity'] for row in product['rows'] if row.get('holder_type')!='warehouse'),5)
        equipment=(await self.client.get('/api/rig-allocation-report?kind=equipment')).json()
        self.assertEqual([(row['rig_id'],row['quantity']) for row in equipment['rows']],[('r09',1)])
        await self.db.equipment_loans.update_one({'equipment_id':'e','status':'out'},{'$set':{'rig_id':'','rig_number':'R09','warehouse_id':'NSW'}})
        legacy=(await self.client.get('/api/rig-allocation-report?kind=equipment')).json()
        self.assertEqual(legacy['rows'][0]['rig_id'],'r09')
        self.actor.update(role='manager',warehouse_id='QLD')
        scoped=(await self.client.get('/api/rig-allocation-report?kind=tool')).json()
        self.assertEqual([row['rig_id'] for row in scoped['rows'] if row.get('holder_type')!='warehouse'],['r21'])
        self.assertEqual((await self.client.get('/api/rig-allocation-report?kind=equipment')).json()['rows'],[])
        self.assertEqual((await self.client.get('/api/rig-allocation-report?kind=tool&warehouse_id=NSW')).json()['rows'],[])
        self.actor.update(role='driller',warehouse_id='NSW',rig_id='r09',rig_ids=['r09'])
        self.assertEqual([row['rig_id'] for row in (await self.client.get('/api/rig-allocation-report?kind=tool')).json()['rows'] if row.get('holder_type')!='warehouse'],['r09'])
        self.assertEqual(await self.db.tool_stock.count_documents({}),3)
        self.assertEqual(await self.db.tool_movements.count_documents({}),0)

    async def test_saved_history_snapshot_reopen_actions_and_scope(self):
        await self.db.stock.update_one({'id':'stock'},{'$set':{'rig_consumable_holdings':{hashlib.sha256(b'r21').hexdigest():2}}})
        body={'kind':'product','warehouse_id':'QLD','search':'PVC','item_ids':['p'],'client_ref':'report-history-123'}
        saved=await self.client.post('/api/rig-allocation-report/history',json=body)
        self.assertEqual(saved.status_code,200,saved.text)
        doc=saved.json();identity=doc['snapshot_id']
        self.assertEqual(sum(row['quantity'] for row in doc['rows']),12)
        await self.db.stock.update_one({'id':'stock'},{'$set':{'qty':1}})
        replay=await self.client.post('/api/rig-allocation-report/history',json=body)
        self.assertEqual(replay.json()['rows'],doc['rows'])
        detail=await self.client.get('/api/rig-allocation-report/history/'+identity)
        self.assertEqual(detail.json()['rows'],doc['rows'])
        event=await self.client.post('/api/rig-allocation-report/history/'+identity+'/activity',json={'action':'print_dialog_requested'})
        self.assertEqual(event.status_code,200)
        bad=await self.client.post('/api/rig-allocation-report/history/'+identity+'/activity',json={'action':'printed_successfully'})
        self.assertEqual(bad.status_code,422)
        history=(await self.client.get('/api/rig-allocation-report/history')).json()
        self.assertEqual(len(history),1)
        self.assertNotIn('rows',history[0])
        self.assertEqual(history[0]['events'][-1]['action'],'print_dialog_requested')
        self.actor.update(role='manager',warehouse_id='NSW')
        self.assertEqual((await self.client.get('/api/rig-allocation-report/history')).json(),[])
        self.assertEqual((await self.client.get('/api/rig-allocation-report/history/'+identity)).status_code,404)
        self.assertEqual((await self.client.post('/api/rig-allocation-report/history/'+identity+'/activity',json={'action':'pdf_open_requested'})).status_code,404)
