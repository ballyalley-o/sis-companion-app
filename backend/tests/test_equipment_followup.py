import unittest
import jwt
from fastapi import HTTPException
from equipment_setup import KitContent, preview_serial, resolve_serial, kit_shortage

class EquipmentFollowupTest(unittest.TestCase):
    def test_register_highlights(self):
        kit = {"kit_items": [KitContent(name=name, register_state=state).record()
            for name, state in [("Bag","present"), ("Stakes","unchecked"), ("Manual",None)]]}
        summary = kit_shortage(kit)
        self.assertFalse(summary["kit_incomplete"])
        self.assertEqual([v["state"] for v in summary["kit_highlights"]], ["present","unchecked"])
        loan = {"checkout_kit_checklist":[{"name":"Bag","status":"missing"}]}
        self.assertEqual(kit_shortage(kit, loan)["kit_highlights"][0]["state"], "missing")


    def test_preview_value_is_the_saved_value_and_user_bound(self):
        secret='test-key-for-reference-generation'
        preview=preview_serial('admin',secret)
        self.assertEqual(resolve_serial(True,preview['serial_number'],preview['serial_reference_token'],'admin',secret),preview['serial_number'])
        with self.assertRaises(HTTPException):resolve_serial(True,preview['serial_number'],preview['serial_reference_token'],'other',secret)
        with self.assertRaises(HTTPException):resolve_serial(True,'CHANGED',preview['serial_reference_token'],'admin',secret)
        with self.assertRaises(jwt.InvalidSignatureError):jwt.decode(preview['serial_reference_token'],secret,algorithms=['HS256'])
    def test_missing_quantity_requires_valid_count_and_note(self):
        with self.assertRaises(ValueError):KitContent(name='Hose',quantity=3,missing_quantity=4,missing_note='Absent')
        with self.assertRaises(ValueError):KitContent(name='Hose',quantity=3,missing_quantity=1)
        item=KitContent(name='Hose',quantity=3,missing_quantity=1,missing_note='One hose absent')
        self.assertEqual(kit_shortage({'kit_items':[item.record()]}),{'kit_missing_total':1,'kit_incomplete':True})
        self.assertEqual(KitContent(name='Gauge',quantity=1).record(),{'name':'Gauge','quantity':1})
    def test_signed_handover_shortage_is_indicated_without_recounting_same_item(self):
        e={'kit_items':[{'name':'Hose','quantity':3,'missing_quantity':1,'missing_note':'Absent'}]}
        loan={'status':'out','checkout_kit_checklist':[{'name':'Hose','expected_quantity':3,'counted_quantity':2,'status':'missing'}]}
        self.assertEqual(kit_shortage(e,loan)['kit_missing_total'],1)

    def test_restocking_a_returned_kit_clears_current_flag_but_not_history(self):
        loan={'status':'returned','return_at':'2026-12-10T00:00:00Z','return_kit_checklist':[{'name':'Hose','expected_quantity':3,'counted_quantity':2,'status':'missing'}]}
        equipment={'kit_items':[{'name':'Hose','quantity':3}]}
        self.assertEqual(kit_shortage(equipment,loan)['kit_missing_total'],1)
        equipment['kit_updated_at']='2026-12-11T00:00:00Z'
        self.assertFalse(kit_shortage(equipment,loan)['kit_incomplete'])
        self.assertEqual(loan['return_kit_checklist'][0]['counted_quantity'],2)

class ReceiptDestinationTest(unittest.IsolatedAsyncioTestCase):
    async def test_exact_receipt_respects_warehouse_scope(self):
        from unittest.mock import AsyncMock, patch, MagicMock
        import server
        db=MagicMock()
        db.receipts.find_one=AsyncMock(return_value={'id':'receipt-1','warehouse_id':'QLD','number':'GR-01'})
        with patch.object(server,'db',db):
            row=await server.receipt_detail('receipt-1',{'id':'u','role':'manager','warehouse_id':'QLD'})
            self.assertEqual(row['id'],'receipt-1')
            db.receipts.find_one.assert_awaited_with({'id':'receipt-1'},server.NOPROJ)
            with self.assertRaises(HTTPException) as error:
                await server.receipt_detail('receipt-1',{'id':'u','role':'manager','warehouse_id':'NSW'})
            self.assertEqual(error.exception.status_code,403)
            db.receipts.find_one.return_value=None
            with self.assertRaises(HTTPException) as error:
                await server.receipt_detail('missing',{'id':'u','role':'admin'})
            self.assertEqual(error.exception.status_code,404)
