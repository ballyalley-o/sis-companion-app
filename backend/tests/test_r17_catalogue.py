import unittest
from unittest.mock import patch
from tests.test_rig_contents import RigContentsTest
from domain.tool.stocktake import normalize,similar,preview,apply,source

class NormalizationTest(unittest.TestCase):
    def test_measurement_and_plural_identity_preserve_distinct_sizes(self):
        self.assertEqual(normalize('HWT casing (0.5m)'),normalize('HWT casing 500 mm'))
        self.assertEqual(normalize('SPT rods'),normalize('SPT rod'))
        self.assertFalse(similar('HQ lifter','PQ lifter'))
        self.assertFalse(similar('HWT casing 1m','HWT casing 3m'))
        data=source();self.assertEqual(len({item['key'] for item in data['items']}),len(data['items']))
        self.assertTrue(all(item.get('suggested_quantity') is None for item in data['items']))

class CatalogueTest(unittest.IsolatedAsyncioTestCase):
    asyncSetUp=RigContentsTest.asyncSetUp
    asyncTearDown=RigContentsTest.asyncTearDown
    async def test_match_alias_conflict_stale_preview_and_repeat(self):
        await self.db.tools.insert_many([{'id':'bucket','name':'Bucket','aliases':['Pails'],'unit':'ea'}, {'id':'rod','name':'Remet rod','unit':'ea'}, {'id':'socket','name':'Socket set','unit':'ea'}])
        def item(name,unit='ea'):
            return dict(name=name,unit=unit,key='r17:'+name,code='R17-'+name,kind='tool',category='General',aliases=[],note='Catalogue only',source_page=1)
        data={'source_file':'Stocktake-r17.pdf','source_sha256':'a'*64,'review':[],'items':[item('Pails'),item('Socket set','set'),item('Remet drill rod 3m'),item('New verified tool')]}
        with patch('domain.tool.stocktake.source',return_value=data):
            plan=await preview(self.db)
            self.assertEqual(plan['counts'],{'add':1,'existing':1,'review':2})
            protected={key:await self.db[key].count_documents({}) for key in ['stock','products','equipment','tool_stock','tool_movements']}
            result=await apply(self.db,plan,{'id':'a','name':'Admin'})
            self.assertEqual([row['status'] for row in result],['added'])
            self.assertEqual(await self.db.tools.count_documents({}),4)
            with self.assertRaises(RuntimeError):await apply(self.db,plan,{'id':'a','name':'Admin'})
            second=await preview(self.db)
            self.assertEqual(second['counts'],{'add':0,'existing':2,'review':2})
            self.assertEqual(await apply(self.db,second,{'id':'a','name':'Admin'}),[])
            self.assertEqual(protected,{key:await self.db[key].count_documents({}) for key in protected})
