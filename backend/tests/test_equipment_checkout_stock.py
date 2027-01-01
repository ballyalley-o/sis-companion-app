"""Equipment setup never issues stock. Explicit sign-out takes use disposable local DBs."""
import os
import asyncio
import uuid
import unittest
from urllib.parse import urlparse
from unittest.mock import patch, AsyncMock
from fastapi import APIRouter, HTTPException
from pydantic import ValidationError
from equipment_checkout_stock import EquipmentCheckoutStock
from equipment_registry import register_equipment_registry, RegistryIn
import server

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'),'Requires explicit local test Mongo')
class CheckoutStockTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1')
        self.client=AsyncIOMotorClient(uri)
        self.db=self.client['test_sis_checkout_'+uuid.uuid4().hex]
        self.user={'id':'a','name':'Admin','role':'admin','warehouse_id':None}
        self.patches=[patch.object(server,'db',self.db),patch.object(server,'audit',AsyncMock()),patch.object(server,'next_record_number',AsyncMock(return_value='0100'))]
        for item in self.patches:item.start()
        await self.db.equipment.create_index('id',unique=True)
        await self.db.equipment.create_index('code',unique=True)
        await self.db.equipment_loans.create_index('id',unique=True)
        await self.db.movements.create_index('id',unique=True)
        await self.db.stock.create_index([('product_id',1),('bin_id',1)],unique=True)
        await self.db.products.insert_many([{'id':'p','name':'Hose','sku':'H1','unit':'ea'},{'id':'q','name':'Clamp','sku':'C1','unit':'ea'}])
        await self.db.bins.insert_many([{'id':'b','code':'SEC4-L2-B06','warehouse_id':'QLD','active':True},{'id':'c','code':'SEC4-L2-B07','warehouse_id':'QLD','active':True}])
        await self.db.stock.insert_many([{'product_id':'p','bin_id':'b','warehouse_id':'QLD','qty':10,'transfer_reserved':2},{'product_id':'q','bin_id':'c','warehouse_id':'QLD','qty':1}])
        self.e=await self.create()
    async def asyncTearDown(self):
        assert self.db.name.startswith('test_sis_checkout_') and self.db.name!=os.environ.get('DB_NAME')
        await self.client.drop_database(self.db.name)
        self.client.close()
        for item in reversed(self.patches):item.stop()
    async def create(self, second=False):
        rows=[{'name':'Hose','quantity':3,'stock_product_id':'p','stock_sku':'H1'}]
        if second: rows.append({'name':'Clamp','quantity':2,'stock_product_id':'q','stock_sku':'C1'})
        return await server.create_equipment(server.EquipmentIn(name='Kit',category='Plant and equipment',warehouse_id='QLD',kit_items=rows),self.user)
    def body(self,takes=None,equipment=None):
        e=equipment or self.e
        return server.CheckoutIn(contents_confirmed=True,kit_checklist=[{'name':row['name'],'expected_quantity':row['quantity'],'counted_quantity':row['quantity'],'status':'present','reviewed':True,**({key:row[key] for key in ('quantity_mode','measurement_unit') if key in row})} for row in e['kit_items']],collector_signature=[[(1,1),(20,20)]],driller_name='Collector',rig_number='R21',condition='good',**({'client_ref':uuid.uuid4().hex,'stock_takes_confirmed':True,'stock_takes':takes} if takes is not None else {}))
    async def qty(self,pid='p'):
        return (await self.db.stock.find_one({'product_id':pid}))['qty']
    async def test_used_count_is_scoped_and_does_not_change_physical_stock(self):
        body = server.UsedCount(expected_qty=10, used_qty=10, revision=0)
        await server.set_used_count("p", "b", body, self.user)
        with self.assertRaises(HTTPException):
            await server.set_used_count("p", "b", body, self.user)
        await server.set_used_count("p", "b", server.UsedCount(expected_qty=10, used_qty=3, revision=1), self.user)
        row = (await server.product_with_stock({"id":"p"}))["locations"][0]
        self.assertEqual((row["qty"], row["used_qty"], row["available_qty"]), (10, 3, 8))
        await self.db.stock.update_one({"product_id":"p"}, {"$inc":{"qty":-1}})
        self.assertTrue((await server.product_with_stock({"id":"p"}))["locations"][0]["used_review"])
        self.assertEqual(await self.db.movements.count_documents({}), 0)

    async def test_ute_quick_attachment(self):
        if not (await self.client.admin.command("hello")).get("setName"):
            self.skipTest("Requires replica set")
        from equipment_quick_checkout import quick_checkout, QuickCheckoutIn
        await self.db.rigs.insert_one(dict(id="r", number="21", warehouse_id="QLD"))
        await self.db.equipment.insert_one(dict(id="pod", code="EQ-PMP-001", name="Fuel pod",
            warehouse_id="QLD", status="available"))
        row = dict(equipment_id="pod", name="Fuel pod", quantity=1, permanent=True)
        async def create(code):
            return await server.create_equipment(server.EquipmentIn(code=code,name="Ute",category="Vehicle",
                warehouse_id="QLD",kit_items=[row],home_bin_id="b"), self.user)
        ute = await create("LGN137")
        with self.assertRaises(HTTPException):
            await create("LGN138")
        self.assertIsNone(await self.db.equipment.find_one({"code":"LGN138"}))
        await self.db.equipment.update_one({"id":ute["id"]},{"$set":{"allocation":{"kind":"rig","rig_id":"r"}}})
        request = QuickCheckoutIn(expected_allocation_version=0, reason="Rig confirmation",
            confirm_unchecked=True,client_ref="test-ute-pod")
        loan = await quick_checkout(self.db,ute["id"],request,self.user,server.ensure_wh_access,server.iso)
        self.assertTrue(loan["kit_loans"][0]["permanent"])
        self.assertEqual(await self.db.equipment_loans.count_documents({"rig_id":"r","status":"out"}),2)
        await server.return_equipment(ute["id"],server.ReturnIn(condition="good",contents_confirmed=True,
            expected_loan_id=loan["id"],kit_equipment_ids=["pod"]),self.user)
        from equipment_attachment import show_parent_locations
        pod = await self.db.equipment.find_one({"id":"pod"})
        await show_parent_locations(self.db,[pod])
        self.assertEqual(pod["storage_location"], "LGN137 · SEC4-L2-B06")

    async def test_removable_attachment(self):
        if not (await self.client.admin.command("hello")).get("setName"):
            self.skipTest("Requires replica set")
        router = APIRouter()
        register_equipment_registry(router,self.db,server.current_user,server.roles,AsyncMock(),server.iso,server.nid,server.JWT_SECRET)
        edit = next(route.endpoint for route in router.routes if route.path=='/equipment/{eid}/registry')
        pod = dict(id="pod", code="EQ-PMP-001", name="Fuel pod", warehouse_id="QLD", status="available")
        await self.db.equipment.insert_one(pod)
        eid = self.e["id"]
        row = dict(equipment_id="pod", name="Fuel pod", quantity=1, removable=True)
        async def save(attached, status="Available", confirmed=None):
            await edit(eid, RegistryIn(name="Trailer", equipment_type="Plant and equipment",
                warehouse_id="QLD", registry_status=status, confirmed_attachment_loan=confirmed,
                confirmed_detach=[] if attached else ["pod"],
                kit_items=self.e["kit_items"] + ([row] if attached else [])), self.user)
        await save(True)
        with self.assertRaises(HTTPException):
            await server.checkout("pod", self.body(), self.user)
        body = self.body()
        with self.assertRaises(HTTPException):
            await server.checkout(eid, body, self.user)
        body.kit_equipment_ids = ["pod"]
        loan = await server.checkout(eid, body, self.user)
        from equipment_handover import tracker_row
        child = await self.db.equipment.find_one({"id":"pod"})
        current = await self.db.equipment_loans.find_one({"id":child["current_loan_id"]})
        self.assertEqual(tracker_row(child, current, server.iso())["tracker_status"], "Attached")
        await edit("pod", RegistryIn(name="Fuel pod", equipment_type="Plant and equipment",
            warehouse_id="QLD", registry_status="Attached"), self.user)
        back = server.ReturnIn(condition="good", contents_confirmed=True, expected_loan_id=current["id"])
        await server.return_equipment("pod", back, self.user)
        root = await self.db.equipment.find_one({"id":eid})
        self.assertEqual(root["current_loan_id"],loan["id"])
        self.assertEqual(root["kit_items"],self.e["kit_items"])
        self.assertEqual((await self.db.equipment_loans.find_one({"id":loan["id"]}))["kit_loans"], [])
        await save(True, "Signed out", loan["id"])
        back.expected_loan_id = loan["id"]
        back.kit_checklist = body.kit_checklist
        back.kit_equipment_ids = ["pod"]
        await server.return_equipment(eid, back, self.user)
        child = await self.db.equipment.find_one({"id":"pod"})
        self.assertIsNone(child["attached_to"])
        self.assertIsNone(child["current_loan_id"])
        self.assertEqual([e["action"] for e in child["registry_events"] if e["action"] != "Registry updated"], ["Attached","Detached"] * 2)

    async def test_trailer_attachment(self):
        if not (await self.client.admin.command("hello")).get("setName"):
            self.skipTest("Requires replica set")
        router = APIRouter()
        register_equipment_registry(router,self.db,server.current_user,server.roles,AsyncMock(),server.iso,server.nid,server.JWT_SECRET)
        edit = next(route.endpoint for route in router.routes if route.path=='/equipment/{eid}/registry')
        pod = dict(id="pod", code="EQ-PMP-001", name="Fuel pod", warehouse_id="QLD", status="available")
        await self.db.equipment.insert_one(pod)
        eid = self.e["id"]
        row = dict(equipment_id="pod", name="Fuel pod", quantity=1, permanent=True)
        async def save(attached, status="Available", confirmed=None):
            await edit(eid, RegistryIn(name="Trailer", equipment_type="Plant and equipment",
                warehouse_id="QLD", registry_status=status, confirmed_attachment_loan=confirmed,
                confirmed_detach=[] if attached else ["pod"],
                kit_items=self.e["kit_items"] + ([row] if attached else [])), self.user)
        await save(True)
        with self.assertRaises(HTTPException):
            await server.checkout("pod", self.body(), self.user)
        body = self.body()
        with self.assertRaises(HTTPException):
            await server.checkout(eid, body, self.user)
        body.kit_equipment_ids = ["pod"]
        loan = await server.checkout(eid, body, self.user)
        self.assertTrue(loan["kit_loans"][0]["permanent"])
        back = server.ReturnIn(condition="good", contents_confirmed=True,
            kit_checklist=body.kit_checklist, expected_loan_id=loan["id"])
        with self.assertRaises(HTTPException):
            await server.return_equipment(eid, back, self.user)
        back.kit_equipment_ids = ["pod"]
        await server.return_equipment(eid, back, self.user)
        child = await self.db.equipment.find_one({"id":"pod"})
        self.assertEqual(child["attached_to"]["id"],eid)
        self.assertIsNone(child["current_loan_id"])
        await save(False)
        self.assertIsNone((await self.db.equipment.find_one({"id":"pod"}))["attached_to"])
        active = await server.checkout(eid, self.body(), self.user)
        with self.assertRaises(HTTPException):
            await save(True, "Signed out")
        await save(True, "Signed out", active["id"])
        joined = await self.db.equipment_loans.find_one({"equipment_id":"pod","status":"out"})
        self.assertEqual(joined["parent_loan_id"], active["id"])
        self.assertEqual(joined["collector_signature"], [])

    async def test_partial_group_checkout_and_return(self):
        if not (await self.client.admin.command("hello")).get("setName"):
            self.skipTest("Requires replica set")
        ids = ["a", "b", "c"]
        await self.db.equipment.insert_many([{"id": k, "code": k, "name": k, "warehouse_id":"QLD",
            "allocation":{"rig_id":"original"}, "status":"available"} for k in ids])
        eid = self.e["id"]
        await self.db.equipment.update_one({"id": eid}, {"$push":{"kit_items":{"$each":[
            {"equipment_id": k,"name":k,"quantity":1} for k in ids]}}})
        body = self.body([{"name":"Hose","product_id":"p","bin_id":"b","quantity":2}])
        body.kit_equipment_ids = ["a","b"]
        await self.db.equipment.update_one({"id":"b"},{"$set":{"status":"maintenance"}})
        with self.assertRaises(HTTPException):
            await server.checkout(eid, body, self.user)
        self.assertEqual(await self.db.equipment_loans.count_documents({}), 0)
        self.assertEqual(await self.qty(), 10)
        await self.db.equipment.update_one({"id":"b"},{"$set":{"status":"available"}})
        loan = await server.checkout(eid, body, self.user)
        self.assertEqual((await server.checkout(eid, body, self.user))["id"], loan["id"])
        self.assertEqual(await self.qty(), 8)
        self.assertEqual(await self.db.equipment_loans.count_documents({"status":"out"}), 3)
        returned = await server.return_equipment(eid, server.ReturnIn(condition="good", contents_confirmed=True,
            kit_checklist=body.kit_checklist, kit_equipment_ids=["a"], expected_loan_id=loan["id"]), self.user)
        self.assertEqual(returned["returned_kit_equipment_ids"], ["a"])
        self.assertEqual(await self.db.equipment_loans.distinct("equipment_id", {"status":"out"}), ["b"])
        self.assertEqual((await self.db.equipment.find_one({"id":"a"}))["allocation"]["rig_id"], "original")
        await server.return_equipment("b",server.ReturnIn(condition="good", contents_confirmed=True), self.user)
        self.assertEqual(await self.db.equipment_loans.count_documents({"status":"out"}),0)

    async def test_create_edit_and_ordinary_signout_never_deduct(self):
        self.assertEqual(await self.qty(),10)
        router=APIRouter()
        register_equipment_registry(router,self.db,server.current_user,server.roles,AsyncMock(),server.iso,server.nid,server.JWT_SECRET)
        edit=next(route.endpoint for route in router.routes if route.path=='/equipment/{eid}/registry')
        await edit(self.e['id'],RegistryIn(name='Updated kit',equipment_type='Plant and equipment',warehouse_id='QLD',registry_status='Available',kit_items=self.e['kit_items']),self.user)
        self.assertEqual(await self.qty(),10)
        await server.checkout(self.e['id'],self.body(),self.user)
        self.assertEqual(await self.qty(),10)
        self.assertEqual(await self.db.movements.count_documents({}),0)
    async def test_only_selected_quantity_deducted_and_retry_is_safe(self):
        request=self.body([{'name':'Hose','product_id':'p','bin_id':'b','quantity':2}])
        first=await server.checkout(self.e['id'],request,self.user)
        self.assertEqual(await self.qty(),8)
        self.assertEqual(first['checkout_stock_takes'][0]['quantity'],2)
        from equipment_handover import native_event
        self.assertEqual(native_event(first)['stock_takes'][0]['quantity'],2)
        self.assertEqual(first['checkout_kit_checklist'][0]['counted_quantity'],3)
        second=await server.checkout(self.e['id'],request,self.user)
        self.assertEqual(first['id'],second['id'])
        self.assertEqual(await self.qty(),8)
        self.assertEqual(await self.db.movements.count_documents({}),1)
        move=await self.db.movements.find_one({})
        self.assertEqual(move['loan_id'],first['id'])
        self.assertEqual(move['driller_name'],'Collector')
        self.assertEqual(move['delta'],-2)
        await server.return_equipment(self.e['id'],server.ReturnIn(contents_confirmed=True,kit_checklist=[{'name':'Hose','expected_quantity':3,'counted_quantity':3,'status':'present','reviewed':True}],condition='good'),self.user)
        self.assertEqual(await self.qty(),8,'A kit return is not an inventory receipt')
        await server.checkout(self.e['id'],self.body(),self.user)
        self.assertEqual(await self.qty(),8,'Already packed contents are not issued again')
    async def test_shortage_rolls_back_and_no_loan_is_saved(self):
        e=await self.create(second=True)
        request=self.body([{'name':'Hose','product_id':'p','bin_id':'b','quantity':2},{'name':'Clamp','product_id':'q','bin_id':'c','quantity':2}],e)
        with self.assertRaises(HTTPException) as error: await server.checkout(e['id'],request,self.user)
        self.assertTrue(error.exception.detail['stock_take_cancelled'])
        self.assertEqual(await self.qty(),10)
        self.assertEqual(await self.qty('q'),1)
        self.assertEqual((await self.db.equipment.find_one({'id':e['id']}))['status'],'available')
        self.assertEqual(await self.db.equipment_loans.count_documents({}),0)
        self.assertEqual(sum(row['delta'] for row in await self.db.movements.find({}).to_list(10)),0)
    async def test_unknown_result_after_debit_replays_without_double_take(self):
        request=self.body([{'name':'Hose','product_id':'p','bin_id':'b','quantity':2}])
        with patch.object(EquipmentCheckoutStock,'movement',AsyncMock(side_effect=RuntimeError('lost response'))):
            with self.assertRaises(RuntimeError): await server.checkout(self.e['id'],request,self.user)
        self.assertEqual(await self.qty(),8)
        loan=await server.checkout(self.e['id'],request,self.user)
        self.assertEqual(await self.qty(),8)
        self.assertEqual(await self.db.equipment_loans.count_documents({}),1)
        self.assertEqual(loan['status'],'out')
    async def test_cannot_take_unlinked_wrong_warehouse_or_excess_items(self):
        await self.db.bins.insert_one({'id':'nsw','code':'Yard','warehouse_id':'NSW','active':True})
        for line in [{'name':'Hose','product_id':'q','bin_id':'b','quantity':1},{'name':'Hose','product_id':'p','bin_id':'nsw','quantity':1},{'name':'Hose','product_id':'p','bin_id':'b','quantity':4}]:
            with self.assertRaises(HTTPException): await server.checkout(self.e['id'],self.body([line]),self.user)
        self.assertEqual(await self.qty(),10)
        self.assertEqual(await self.db.equipment_loans.count_documents({}),0)
    async def test_concurrent_signouts_cannot_oversell_reserved_stock(self):
        a,b=await self.create(),await self.create()
        for e in (a,b):
            e['kit_items'][0]['quantity']=6
            await self.db.equipment.update_one({'id':e['id']},{'$set':{'kit_items':e['kit_items']}})
        results=await asyncio.gather(*[server.checkout(e['id'],self.body([{'name':'Hose','product_id':'p','bin_id':'b','quantity':6}],e),self.user) for e in (a,b)],return_exceptions=True)
        self.assertEqual(sum(isinstance(row,dict) for row in results),1)
        self.assertEqual(await self.qty(),4)
        self.assertEqual((await self.db.stock.find_one({'product_id':'p'}))['transfer_reserved'],2)
    async def test_confirmation_and_signature_are_required(self):
        with self.assertRaises(ValidationError): server.CheckoutIn(**{**self.body().model_dump(),'stock_takes':[{'name':'Hose','product_id':'p','bin_id':'b','quantity':1}]})
        with self.assertRaises(ValidationError): server.CheckoutIn(**{**self.body().model_dump(),'collector_signature':[]})

    async def test_changed_retry_cannot_deduct_new_quantity(self):
        request=self.body([{'name':'Hose','product_id':'p','bin_id':'b','quantity':2}])
        await server.checkout(self.e['id'],request,self.user)
        request.stock_takes[0].quantity=1
        with self.assertRaises(HTTPException): await server.checkout(self.e['id'],request,self.user)
        self.assertEqual(await self.qty(),8)

    async def test_interruption_after_equipment_change_finishes_original_loan(self):
        request=self.body([{'name':'Hose','product_id':'p','bin_id':'b','quantity':2}])
        collection_type=type(self.db.equipment_loans)
        original=collection_type.update_one
        async def interrupt(collection,*args,**kwargs):
            if collection.name=='equipment_loans': raise RuntimeError('interrupted loan save')
            return await original(collection,*args,**kwargs)
        with patch.object(collection_type,'update_one',interrupt):
            with self.assertRaises(RuntimeError): await server.checkout(self.e['id'],request,self.user)
        self.assertEqual((await self.db.equipment.find_one({'id':self.e['id']}))['status'],'checked_out')
        loan=await server.checkout(self.e['id'],request,self.user)
        self.assertEqual(await self.qty(),8)
        self.assertEqual(loan['status'],'out')
        self.assertEqual(await self.db.equipment_loans.count_documents({}),1)

    async def test_review_reassign_and_delete(self):
        router = APIRouter()
        register_equipment_registry(router, self.db, lambda: self.user, lambda *_: lambda: self.user, AsyncMock(), server.iso, server.nid)
        from catalogue_choice import ChoiceChange
        route = {r.name: r.endpoint for r in router.routes}
        await self.db.equipment.update_one({}, {"$set": {"category":"Cable reel", "equipment_type":"Cable reel","identifier":"Unit"}})
        await self.db.tools.insert_one({"id":"t","category":"Misc","code":"T1","name":"Test"})
        for kind, old, new in [("identifier","Unit","Set"),("tool_category","Misc","General"),("type","Cable reel","Air compressor")]:
            preview = await route["impact"](kind, old, self.user)
            self.assertEqual(preview["count"], 1)
            change = ChoiceChange(name=old, action="delete", review=preview["review"])
            with self.assertRaises(HTTPException):
                await route["manage"](kind, change, self.user)
            await route["manage"](kind, change.model_copy(update={"action":"reassign","replacement":new}), self.user)
            with self.assertRaises(HTTPException):
                await route["manage"](kind, change, self.user)
            refreshed = await route["impact"](kind, old, self.user)
            self.assertEqual(refreshed["count"], 0)
            await route["manage"](kind, change.model_copy(update={"review":refreshed["review"]}), self.user)
            values = await route["choices"](kind, self.user)
            self.assertNotIn(old, values)
            self.assertIn(new, values)
