"""Holdings reports read the ledger without exposing unassigned rig identities."""
import hashlib
import unittest
from tests.test_rig_tool_inventory import ToolInventoryTest

class ToolHoldingsTest(ToolInventoryTest):
    async def test_breakdown_combines_bins_preserves_totals_and_is_read_only(self):
        own=hashlib.sha256(b'r21').hexdigest();other=hashlib.sha256(b'other').hexdigest()
        await self.db.rigs.insert_one({'id':'other','number':'RIG-09','warehouse_id':'QLD'})
        await self.db.tool_stock.update_one({'tool_id':'t'},{'$set':{'qty':5,'rig_tool_holdings':{own:2,other:3}}})
        await self.db.tool_stock.insert_one({'tool_id':'t','warehouse_id':'QLD','bin_id':'','qty':0,'rig_tool_holdings':{own:1,'deleted-rig-key':4}})
        await self.db.tool_stock.insert_one({'tool_id':'t','warehouse_id':'NSW','bin_id':'elsewhere','qty':100,'rig_tool_holdings':{other:50}})
        protected={key:await self.db[key].count_documents({}) for key in ['tool_stock','tool_movements','tool_operations']}
        response=await self.client.get('/api/tools/t/holdings',params={'warehouse_id':'QLD'})
        self.assertEqual(response.status_code,200,response.text)
        data=response.json();self.assertEqual(data['warehouse_quantity'],5);self.assertEqual(data['rig_quantity'],10);self.assertEqual(data['total_quantity'],15)
        self.assertEqual({row['rig_id']:row['quantity'] for row in data['rigs']},{'r21':3,'other':3})
        self.assertEqual(data['unlinked_quantity'],4)
        self.assertEqual(sum(row['quantity'] for row in data['rigs'])+data['restricted_quantity']+data['unlinked_quantity']+data['warehouse_quantity'],data['total_quantity'])
        self.assertEqual(protected,{key:await self.db[key].count_documents({}) for key in protected})
        self.actor.update(role='driller',warehouse_id='QLD',rig_id='r21',rig_ids=['r21'])
        limited=(await self.client.get('/api/tools/t/holdings',params={'warehouse_id':'QLD'})).json()
        self.assertEqual([row['rig_id'] for row in limited['rigs']],['r21']);self.assertEqual(limited['restricted_quantity'],3);self.assertEqual(limited['total_quantity'],15)
        self.assertNotIn('RIG-09',str(limited));self.assertNotIn('deleted-rig-key',str(limited))
        self.assertEqual((await self.client.get('/api/tools/t/holdings',params={'warehouse_id':'NSW'})).status_code,403)
    async def test_unrecorded_and_empty_holdings_are_distinct(self):
        await self.db.tools.insert_one({'id':'empty','name':'Not counted','code':'NEW','unit':'m'})
        data=(await self.client.get('/api/tools/empty/holdings',params={'warehouse_id':'QLD'})).json()
        self.assertFalse(data['recorded']);self.assertEqual(data['rigs'],[])
        await self.db.tool_stock.update_one({'tool_id':'t'},{'$set':{'qty':0}})
        zero=(await self.client.get('/api/tools/t/holdings',params={'warehouse_id':'QLD'})).json()
        self.assertTrue(zero['recorded']);self.assertEqual(zero['total_quantity'],0)
        self.assertEqual((await self.client.get('/api/tools/missing/holdings',params={'warehouse_id':'QLD'})).status_code,404)
        self.assertEqual((await self.client.get('/api/tools/t/holdings',params={'warehouse_id':'invalid'})).status_code,422)
        self.actor.update(role='manager',warehouse_id='NSW')
        self.assertEqual((await self.client.get('/api/tools/t/holdings',params={'warehouse_id':'QLD'})).status_code,403)
