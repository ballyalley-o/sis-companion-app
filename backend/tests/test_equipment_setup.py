import unittest
from fastapi import HTTPException
from equipment_setup import equipment_profile, internal_serial
from equipment_registry import RegistryIn
from equipment_checklist import KitCheck, check_contents, return_contents
from rig_identity import rig_numbers

class EquipmentSetupTest(unittest.TestCase):
    def test_contents_only_profile_and_internal_reference(self):
        self.assertEqual(equipment_profile({'name':'Packer testing unit'}), {'track_registration':False,'track_service':False})
        self.assertTrue(equipment_profile({'name':'Heavy vehicle'})['track_registration'])
        self.assertFalse(equipment_profile({'name':'Heavy vehicle','track_registration':False})['track_registration'])
        self.assertNotEqual(internal_serial(),internal_serial())
        self.assertTrue(internal_serial().startswith('SIS-EQ-'))
    def test_structured_kit_keeps_legacy_names(self):
        body=RegistryIn(name='Packer',equipment_type='Plant and equipment',warehouse_id='QLD',registry_status='Available',kit_items=[{'name':'Hose','quantity':3}])
        self.assertEqual(body.kit_contents,['Hose'])
        with self.assertRaises(ValueError):RegistryIn(name='Packer',equipment_type='Plant and equipment',warehouse_id='QLD',registry_status='Available',kit_items=[{'name':'Hose','quantity':0}])
    def test_stock_reference_is_kept_in_kit_record(self):
        body = RegistryIn(name='Packer', equipment_type='Plant and equipment', warehouse_id='QLD', registry_status='Available', kit_items=[{'name':'Hose', 'quantity':3, 'stock_product_id':'p1', 'stock_sku':'HOSE-1'}])
        record = body.kit_items[0].record()
        self.assertEqual(record['stock_product_id'], 'p1')
        self.assertEqual(record['stock_sku'], 'HOSE-1')
        self.assertEqual(record['quantity'], 3)
        self.assertEqual(body.kit_contents, ['Hose'])

    def test_quantities_checked_and_shortfall_explained(self):
        expected=[{'name':'Hose','quantity':3}]
        with self.assertRaises(HTTPException):check_contents(expected,[KitCheck(name='Hose',status='present',reviewed=True)],'')
        with self.assertRaises(HTTPException):check_contents(expected,[KitCheck(name='Hose',status='missing',reviewed=True,counted_quantity=2)],'')
        item=KitCheck(name='Hose',status='missing',reviewed=True,counted_quantity=2)
        summary,_=check_contents(expected,[item],'One hose missing')
        self.assertIn('2/3',summary)
        self.assertEqual(item.expected_quantity,3)
        snapshot={'checkout_kit_checklist':[item.model_dump(exclude_none=True)]}
        self.assertEqual(return_contents({'kit_items':[{'name':'Hose','quantity':9}]},snapshot),expected)
        with self.assertRaises(HTTPException):check_contents(expected,[KitCheck(name='Hose',status='present',reviewed=True,counted_quantity=2)],'')
    def test_legacy_checklist_stays_compatible(self):
        item=KitCheck(name='Hose',status='present',reviewed=True)
        check_contents(['Hose'],[item],'')
        self.assertNotIn('expected_quantity',item.model_dump(exclude_none=True))
    def test_number_history_keeps_explicit_previous_values(self):
        values=rig_numbers({'number':'RIG-21','legion_id':'LGN021','previous_numbers':['R05']},{'identifier':'R21'})
        self.assertIn('LGN021',values);self.assertIn('R21',values);self.assertIn('R05',values)

class KitLinkTest(unittest.IsolatedAsyncioTestCase):
    async def test_catalogue_links(self):
        from equipment_setup import KitContent, validate_kit_links
        from unittest.mock import AsyncMock
        db = {"tools": AsyncMock(), "equipment": AsyncMock()}
        for table in db.values():
            table.count_documents.return_value = 1
        tool = KitContent(name="Wrench", tool_id="t", quantity=3)
        asset = KitContent(name="Pump", equipment_id="a")
        self.assertEqual(tool.record()["tool_id"], "t")
        self.assertEqual(asset.record()["equipment_id"], "a")
        await validate_kit_links(db, [tool, asset], "QLD", "parent")
        self.assertEqual(db["equipment"].count_documents.call_args.args[0]["warehouse_id"], "QLD")
        for items in ([asset, asset], [tool, tool]):
            with self.assertRaises(HTTPException):
                await validate_kit_links(db, items, "QLD")
        with self.assertRaises(HTTPException):
            await validate_kit_links(db, [asset], "QLD", "a")
        with self.assertRaises(ValueError):
            KitContent(name="Pump", equipment_id="a", quantity=2)
        with self.assertRaises(ValueError):
            KitContent(name="Pump", equipment_id="a", tool_id="t")
        db["equipment"].count_documents.return_value = 0
        with self.assertRaises(HTTPException):
            await validate_kit_links(db, [asset], "QLD")
