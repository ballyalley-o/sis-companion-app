"""Admin-only unchecked rig custody is explicit, indefinite and replay-safe."""
import os
import unittest
from unittest.mock import patch
from fastapi import HTTPException
from equipment_quick_checkout import quick_checkout, QuickCheckoutIn
from equipment_handover import native_event, EquipmentHandover
from equipment_circulation import equipment_status
from tests.test_equipment_checkout_stock import CheckoutStockTest
import server

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'), 'Requires isolated local Mongo')
class QuickCheckoutTest(unittest.IsolatedAsyncioTestCase):
    create = CheckoutStockTest.create
    qty = CheckoutStockTest.qty
    asyncTearDown = CheckoutStockTest.asyncTearDown
    async def asyncSetUp(self):
        await CheckoutStockTest.asyncSetUp(self)
        await self.db.rigs.insert_one({'id':'rig21','number':'R21','warehouse_id':'QLD','active':True})
        self.allocation={'kind':'rig','tenure':'permanent','rig_id':'rig21','label':'R21'}
        await self.db.equipment.update_one({'id':self.e['id']},{'$set':{'allocation':self.allocation,'allocation_version':1}})
    def request(self, **changes):
        return QuickCheckoutIn(expected_allocation_version=1,reason='Confirm existing rig custody',confirm_unchecked=True,client_ref='quick-checkout-test',**changes)
    async def checkout(self, body=None, user=None):
        return await quick_checkout(self.db,self.e['id'],body or self.request(),user or self.user,server.ensure_wh_access,server.iso)
    async def test_admin_rig_only_unchecked_custody_and_exactly_one_log(self):
        loan=await self.checkout()
        self.assertEqual(loan['rig_id'],'rig21')
        self.assertEqual(loan['rig_number'],'R21')
        self.assertIsNone(loan['due_at'])
        self.assertTrue(loan['indefinite'])
        self.assertEqual(loan['collector_signature'],[])
        self.assertTrue(loan['signature_waived'])
        self.assertEqual(loan['checkout_condition'],'To be determined')
        self.assertFalse(loan['checkout_contents_confirmed'])
        self.assertEqual(loan['checkout_kit_checklist'],[])
        self.assertEqual(await self.qty(),10)
        asset=await self.db.equipment.find_one({'id':self.e['id']})
        self.assertEqual(asset['allocation'],self.allocation)
        self.assertEqual(equipment_status(asset,loan,'2099-01-01'),'Signed out')
        again=await self.checkout()
        self.assertEqual(again['id'],loan['id'])
        self.assertEqual(await self.db.equipment_loans.count_documents({}),1)
        self.assertEqual(await self.db.audit_logs.count_documents({'action':'equipment.quick_checkout'}),1)
        event=native_event(loan)
        self.assertFalse(event['collector_signed'])
        self.assertTrue(event['signature_waived'])
        logs=await EquipmentHandover(self.db).list(equipment_id=self.e['id'])
        saved=next(row for row in logs['items'] if row['action']=='Signed out')
        self.assertTrue(saved['signature_waived'])
    async def test_manager_temporary_state_and_stale_allocation_rejected(self):
        with self.assertRaises(HTTPException) as error:await self.checkout(user={**self.user,'role':'manager'})
        self.assertEqual(error.exception.status_code,403)
        await self.db.equipment.update_one({'id':self.e['id']},{'$set':{'allocation.tenure':'temporary','allocation.until':'2001-01-01'}})
        with self.assertRaises(HTTPException):await self.checkout()
        await self.db.equipment.update_one({'id':self.e['id']},{'$set':{'allocation':{'kind':'state','tenure':'permanent','group':'QLD'}}})
        with self.assertRaises(HTTPException):await self.checkout()
        await self.db.equipment.update_one({'id':self.e['id']},{'$set':{'allocation':self.allocation,'allocation_version':2}})
        with self.assertRaises(HTTPException):await self.checkout()
        self.assertEqual(await self.db.equipment_loans.count_documents({}),0)
    async def test_temporary_deadline(self):
        await self.db.equipment.update_one({'id':self.e['id']},{'$set':{'allocation.tenure':'temporary','allocation.until':'2099-01-01'}})
        loan = await self.checkout()
        self.assertFalse(loan['indefinite'])
        audit = await self.db.audit_logs.find_one({'id':loan['id']})
        self.assertEqual(audit['details']['due_at'], loan['due_at'])
        self.assertEqual(loan['due_at'], '2099-01-01T13:59:59.999999+00:00')
        self.assertTrue(loan['signature_waived'])

    async def test_temporary_open(self):
        await self.db.equipment.update_one({'id':self.e['id']},{'$set':{'allocation.tenure':'temporary'}})
        self.assertTrue((await self.checkout())['indefinite'])

    async def test_interruption_after_custody_recovers_same_loan(self):
        collection_type=type(self.db.equipment_loans)
        original=collection_type.update_one
        async def interrupted(collection,*args,**kwargs):
            if collection.name=='equipment_loans':raise RuntimeError('interrupted')
            return await original(collection,*args,**kwargs)
        with patch.object(collection_type,'update_one',interrupted):
            with self.assertRaises(RuntimeError):await self.checkout()
        self.assertEqual((await self.db.equipment.find_one({'id':self.e['id']}))['status'],'checked_out')
        loan=await self.checkout()
        self.assertEqual(await self.db.equipment_loans.count_documents({}),1)
        self.assertEqual(loan['handover_mode'],'admin_quick')
    async def test_retry_with_different_reason_and_double_loan_are_rejected(self):
        await self.checkout()
        changed=self.request().model_copy(update={'reason':'Different reason'})
        with self.assertRaises(HTTPException):await self.checkout(changed)
        another=self.request().model_copy(update={'client_ref':'another-request'})
        with self.assertRaises(HTTPException):await self.checkout(another)
    async def test_normal_signed_checkout_allows_indefinite_without_waiving_checks(self):
        body=CheckoutStockTest.body(self).model_copy(update={'due_days':None})
        loan=await server.checkout(self.e['id'],body,self.user)
        self.assertIsNone(loan['due_at'])
        self.assertTrue(loan['indefinite'])
        self.assertTrue(loan['collector_signature'])
        self.assertTrue(loan['checkout_contents_confirmed'])
