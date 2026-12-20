"""Dispatch-order validation plus isolated real-Mongo stock/concurrency checks.

Set ORDER_TEST_MONGO_URL only for a local Docker Mongo. Each test gets a generated
test_sis_order_* database. It never writes the application's database.
"""
import asyncio
from datetime import datetime, timezone
import os
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock
from urllib.parse import urlparse
import uuid
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError
from order_api import OrderIn, CreateIn, EditIn, StatusIn, OrderService, register_order_routes
from account_policy import role_allowed


def draft(**changes):
    return {"recipient_type":"rig","warehouse_id":"QLD","representative_name":"Collector","dispatch_type":"collection","items":[{"product_id":"p1","qty":4}],**changes}

def stamp(): return datetime.now(timezone.utc).isoformat()
USER = {"id":"admin","name":"Warehouse Admin","role":"admin"}

class ValidationTest(unittest.TestCase):
    def test_warehouse_destination_and_draft_validation(self):
        with self.assertRaises(ValidationError): OrderIn(**draft(recipient_type="warehouse"))
        warehouse = OrderIn(**draft(recipient_type="warehouse", destination_site="TOWNSVILLE"))
        self.assertEqual(warehouse.customer_name, "Legion / SIS Townsville")
        self.assertEqual(warehouse.warehouse_id, "QLD")
        OrderIn(**draft(status="draft", items=[], representative_name=""))
        with self.assertRaises(ValidationError): OrderIn(**draft(status="ready", items=[]))

    def test_supplier_item_is_separate_and_quantity_optional(self):
        body = OrderIn(**draft(items=[], supplier_items=[{"name": "Gatics", "supplier": "Supplier", "note": "1 pallet, shipped from supplier"}]))
        self.assertEqual(body.items, [])
        self.assertIsNone(body.supplier_items[0].qty)
        self.assertEqual(body.model_dump()["supplier_items"][0]["note"], "1 pallet, shipped from supplier")
        for qty in (0, -1, float("inf")):
            with self.assertRaises(ValidationError):
                OrderIn(**draft(supplier_items=[{"name": "Gatics", "qty": qty}]))
        with self.assertRaises(ValidationError):
            OrderIn(**draft(supplier_items=[{"name": " "}]))
        with self.assertRaises(ValidationError):
            OrderIn(**draft(supplier_items=[{"name": "Gatics", "product_id": "p1"}]))

    def test_manual_lines_are_valid_without_catalogue_product(self):
        row={"name":"External tool", "qty":2.5,"unit":"m"}
        model=OrderIn(**draft(items=[], manual_items=[row]))
        self.assertEqual(model.manual_items[0].qty,2.5)
        self.assertTrue(model.manual_items[0].include_manifest)
        for invalid in ({**row,"name":" "},{**row,"qty":0},{**row,"qty":float("inf")},{**row,"unit":" "}):
            with self.assertRaises(ValidationError): OrderIn(**draft(manual_items=[invalid]))

    def test_conditional_fields(self):
        rig = OrderIn(**draft(rig_number='rig-01',customer_name='ignored'))
        self.assertEqual(rig.customer_name,'Legion Drilling')
        self.assertEqual(rig.rig_number,'RIG-01')
        with self.assertRaises(ValidationError): OrderIn(**draft(recipient_type='customer'))
        with self.assertRaises(ValidationError): OrderIn(**draft(dispatch_type='delivery'))
        customer=OrderIn(**draft(recipient_type='customer',customer_name='Customer',rig_number='hidden',dispatch_type='delivery',delivery_address='Address'))
        self.assertEqual(customer.rig_number,'')
    def test_per_package_dimensions(self):
        row = {"kind":"pallet", "package_number":1, "length_mm":1200, "width_mm":1000, "height_mm":900}
        order = OrderIn(**draft(pallet_count=2, package_dimensions=[row, {**row, "package_number":2, "height_mm":1200}]))
        self.assertEqual(order.package_dimensions[1].height_mm, 1200)
        for rows in [[{**row, "length_mm":0}], [row, row], [{**row, "package_number":3}], [{**row, "height_mm":float("inf")}]]:
            with self.assertRaises(ValidationError):
                OrderIn(**draft(pallet_count=2, package_dimensions=rows))
        self.assertEqual(OrderIn(**draft()).package_dimensions, [])
    def test_manifest_fields(self):
        with self.assertRaises(ValidationError): OrderIn(**draft(dispatch_type='freight'))
        with self.assertRaises(ValidationError): OrderIn(**draft(dispatch_date='2026-02-30'))
        with self.assertRaises(ValidationError): OrderIn(**draft(box_count=-1))
        manifest = OrderIn(**draft(dispatch_type='freight', delivery_address='Destination', dispatch_date='2026-12-03', connote_number='CN-42', box_count=2))
        self.assertEqual(manifest.model_dump()['dispatch_date'], '2026-12-03')
        self.assertEqual(manifest.connote_number, 'CN-42')
        self.assertEqual(manifest.box_count, 2)
    def test_quantities_duplicates_and_client_totals(self):
        with self.assertRaises(ValidationError): OrderIn(**draft(items=[{'product_id':'p1','qty':0}]))
        with self.assertRaises(ValidationError): OrderIn(**draft(items=[{'product_id':'p1','qty':1},{'product_id':'p1','qty':1}]))
        with self.assertRaises(ValidationError): OrderIn(**draft(total_item=999))
    def test_permission_and_region_barriers(self):
        user={'id':'d','role':'driller','warehouse_id':'QLD'}
        async def actor(): return user
        def roles(*allowed):
            async def check(u=Depends(actor)):
                if not role_allowed(u['role'],allowed): raise HTTPException(403)
                return u
            return check
        def ensure(u,wh):
            if u['role']=='manager' and u['warehouse_id']!=wh: raise HTTPException(403)
        api=APIRouter();register_order_routes(api,SimpleNamespace(),roles,lambda u,wh:wh,ensure,AsyncMock(),stamp)
        app=FastAPI();app.include_router(api);client=TestClient(app)
        self.assertEqual(client.get('/orders').status_code,403)
        self.assertEqual(client.post('/orders',json=draft(client_ref='ref-12345')).status_code,403)
        self.assertEqual(client.put('/orders/o',json=draft(client_ref='edit-ref-123',expected_updated_at='old')).status_code,403)
        self.assertEqual(client.post('/orders/o/edit-preview',json=draft()).status_code,403)
        user['role']='manager'
        self.assertEqual(client.post('/orders/preview',json=draft(warehouse_id='NSW')).status_code,403)

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'),'Requires isolated local Mongo integration runner')
class MongoOrderTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1'), 'Refuse a remote test database'
        self.client=AsyncIOMotorClient(uri)
        self.db=self.client['test_sis_order_'+uuid.uuid4().hex]
        await self.db.orders.create_index('id',unique=True)
        await self.db.orders.create_index('request_key',unique=True)
        await self.db.orders.create_index('manifest_id',unique=True,sparse=True)
        await self.db.movements.create_index('id',unique=True)
        await self.db.stock.create_index([('product_id',1),('bin_id',1)],unique=True)
        await self.db.products.insert_many([{'id':'p1','sku':'SKU1','name':'Product 1','unit':'ea'},{'id':'p2','sku':'SKU2','name':'Product 2','unit':'bag'}])
        await self.db.bins.insert_many([{'id':'b1','code':'SEC1-L1-B1','warehouse_id':'QLD','active':True},{'id':'b2','code':'SEC2-L1-B1','warehouse_id':'QLD','active':True}])
        await self.db.stock.insert_many([{'id':'s1','product_id':'p1','bin_id':'b1','warehouse_id':'QLD','qty':6},{'id':'s2','product_id':'p2','bin_id':'b2','warehouse_id':'QLD','qty':2}])
        self.service=OrderService(self.db,AsyncMock(),stamp)
    async def asyncTearDown(self):
        assert self.db.name.startswith('test_sis_order_') and self.db.name != os.environ.get('DB_NAME')
        await self.client.drop_database(self.db.name)
        self.client.close()
    async def quantity(self,pid='p1'):
        return sum(r['qty'] for r in await self.db.stock.find({'product_id':pid}).to_list(50))
    async def create(self,**changes):
        return await self.service.create(CreateIn(**draft(client_ref=uuid.uuid4().hex,**changes)),USER)
    async def edit(self, order, **changes):
        body = EditIn(**draft(client_ref=uuid.uuid4().hex, expected_updated_at=order["updated_at"], **changes))
        return await self.service.operate(order["id"], "edit_" + body.client_ref, "edit", USER, edit=body)
    async def test_supplier_lines_create_edit_and_retry_without_stock(self):
        supplier = [{"name": "Supplier gatics", "supplier": "Supplier", "note": "1 pallet shipped separately"}]
        body = CreateIn(**draft(client_ref=uuid.uuid4().hex, items=[], supplier_items=supplier))
        order = await self.service.create(body, USER)
        self.assertEqual(order["supplier_items"][0]["name"], "Supplier gatics")
        self.assertIsNone(order["supplier_items"][0]["qty"])
        self.assertEqual(order["items"], [])
        self.assertEqual(order["total_item"], 0)
        self.assertEqual(order["allocations"], [])
        replay = await self.service.create(body, USER)
        self.assertEqual(replay["id"], order["id"])
        self.assertEqual(await self.quantity(), 6)
        mixed = await self.edit(order, supplier_items=supplier)
        self.assertEqual(mixed["supplier_items"][0]["note"], supplier[0]["note"])
        self.assertEqual(mixed["total_item"], 4)
        self.assertEqual(await self.quantity(), 2)
        changed = await self.edit(mixed, supplier_items=[{**supplier[0], "qty": 3, "note": "Updated supplier note"}])
        self.assertEqual(changed["supplier_items"][0]["qty"], 3)
        self.assertEqual(await self.quantity(), 2)
        self.assertTrue(any(event.get("action") == "edit" for event in changed["history"]))

    async def test_manual_lines_create_edit_and_retry_without_stock_changes(self):
        row={"name":"External tool", "sku":"EXT", "qty":2, "unit":"ea", "note":"Customer supplied", "include_manifest":True}
        body=CreateIn(**draft(client_ref=uuid.uuid4().hex,items=[],manual_items=[row]))
        order=await self.service.create(body,USER)
        self.assertEqual(order["manual_items"][0]["name"],"External tool")
        self.assertEqual(order["items"],[])
        self.assertEqual(order["allocations"],[])
        self.assertEqual(await self.quantity(),6)
        replay=await self.service.create(body,USER)
        self.assertEqual(replay["id"],order["id"])
        changed=await self.edit(order,items=[],manual_items=[{**row,"qty":3,"include_manifest":False}])
        self.assertEqual(changed["manual_items"][0]["qty"],3)
        self.assertFalse(changed["manual_items"][0]["include_manifest"])
        self.assertEqual(await self.quantity(),6)
        mixed=await self.edit(changed,manual_items=[row])
        self.assertEqual(await self.quantity(),2)
        self.assertEqual(mixed["total_item"],4)
        self.assertEqual(await self.db.products.count_documents({}),2)
        legacy=await self.edit(mixed,order_number="Legacy metadata edit")
        self.assertEqual(legacy["manual_items"][0]["name"],row["name"])
        cleared=await self.edit(legacy,manual_items=[])
        self.assertEqual(cleared["manual_items"],[])
        self.assertEqual(await self.quantity(),2)

    async def test_draft_preparing_ready_stock_lifecycle(self):
        order = await self.create(status="draft", items=[], representative_name="")
        second = await self.create(status="draft", items=[], representative_name="")
        self.assertNotEqual(order["id"], second["id"])
        self.assertFalse(order.get("manifest_id"))
        self.assertEqual(await self.quantity(), 6)
        self.assertIsNone(order["pending_operation"])
        planning = await self.edit(order, status="preparing")
        self.assertEqual(planning["status"], "preparing")
        self.assertEqual(await self.quantity(), 6)
        ready = await self.edit(planning, status="ready")
        self.assertEqual(ready["status"], "ready")
        self.assertEqual(ready["manifest_id"], "0014")
        self.assertEqual(await self.quantity(), 2)
        draft_again = await self.edit(ready, status="draft", items=[], representative_name="")
        self.assertEqual(draft_again["status"], "draft")
        self.assertEqual(await self.quantity(), 6)
        self.assertEqual(draft_again["manifest_id"], "0014")
        self.assertEqual(draft_again["items"], [])

    async def test_preparing_shortage_never_deducts_and_blocks_direct_allocation(self):
        order = await self.create(status="preparing", items=[{"product_id":"p1","qty":20}])
        self.assertEqual(order["status"], "preparing")
        self.assertEqual(await self.quantity(), 6)
        with self.assertRaises(HTTPException):
            await self.service.operate(order["id"], "direct-allocate", "allocate", USER)
        with self.assertRaises(HTTPException):
            await self.edit(order, status="ready", items=[{"product_id":"p1","qty":20}])
        waiting = await self.edit(order, status="ready", items=[{"product_id":"p1","qty":20}], allow_waiting_stock=True)
        self.assertEqual(waiting["status"], "waiting_for_stock")
        self.assertEqual(await self.quantity(), 6)

    async def test_townsville_stock_is_independent_and_order_cancellation_restores_it(self):
        from warehouse import initialize_warehouses
        from domain.warehouse.repository import read_layout
        await self.db.warehouses.insert_one({"id":"QLD", "name":"Existing warehouse"})
        await initialize_warehouses(self.db)
        await initialize_warehouses(self.db)
        self.assertEqual(await self.db.warehouses.count_documents({}),3)
        self.assertEqual((await self.db.warehouses.find_one({"id":"QLD"}))["name"],"Existing warehouse")
        self.assertEqual((await read_layout(self.db,"TOWNSVILLE"))["sections"],[])
        await self.db.bins.insert_one({"id":"town-bin", "code":"SEC1-L1-B01", "warehouse_id":"TOWNSVILLE", "active":True})
        await self.db.stock.insert_one({"id":"town-stock", "product_id":"p1", "bin_id":"town-bin", "warehouse_id":"TOWNSVILLE", "qty":9})
        order = await self.create(warehouse_id="TOWNSVILLE", recipient_type="warehouse", destination_site="QLD")
        self.assertEqual(order["status"],"ready")
        self.assertEqual((await self.db.stock.find_one({"id":"town-stock"}))["qty"],5)
        self.assertEqual((await self.db.stock.find_one({"id":"s1"}))["qty"],6)
        await self.service.operate(order["id"],"cancel","cancel",USER)
        self.assertEqual((await self.db.stock.find_one({"id":"town-stock"}))["qty"],9)
        self.assertEqual((await self.db.stock.find_one({"id":"s1"}))["qty"],6)

    async def test_cancel_draft_without_manifest_or_stock_changes(self):
        order = await self.create(status="draft", items=[], representative_name="")
        cancelled = await self.service.operate(order["id"], "cancel", "cancel", USER)
        self.assertEqual(cancelled["status"], "cancelled")
        self.assertFalse(cancelled.get("manifest_id"))
        self.assertEqual(await self.quantity(), 6)
        self.assertEqual(await self.db.movements.count_documents({}), 0)

    async def test_edit_metadata_preserves_allocation_and_manifest(self):
        order = await self.create()
        updated = await self.edit(order, notes="Revised notes", pallet_count=2)
        self.assertEqual(updated["manifest_id"], order["manifest_id"])
        self.assertEqual(updated["notes"], "Revised notes")
        self.assertEqual(updated["total_pallet_stillage"], 2)
        self.assertEqual(await self.quantity(), 2)
        self.assertEqual(await self.db.movements.count_documents({}), 1)
        self.assertEqual(updated["history"][-1]["action"], "edit")
        self.assertEqual(updated["history"][-1]["before"]["notes"], "")
        with self.assertRaises(HTTPException): await self.edit(order, notes="Stale edit")
    async def test_dimensions_saved_and_edited_without_stock_changes(self):
        row = {"kind":"pallet", "package_number":1, "length_mm":1200, "width_mm":1000, "height_mm":900}
        order = await self.create(pallet_count=1, package_dimensions=[row])
        self.assertEqual(order["package_dimensions"][0]["length_mm"], 1200)
        edited = await self.edit(order, pallet_count=1, package_dimensions=[{**row, "height_mm":1100}])
        self.assertEqual(edited["package_dimensions"][0]["height_mm"], 1100)
        self.assertEqual(edited["history"][-1]["before"]["package_dimensions"][0]["height_mm"], 900)
        self.assertEqual(await self.quantity(), 2)
        self.assertEqual(await self.db.movements.count_documents({}), 1)
    async def test_edit_quantity_and_product_then_cancel(self):
        order = await self.create()
        updated = await self.edit(order, items=[{"product_id":"p1", "qty":5}])
        self.assertEqual(await self.quantity(), 1)
        self.assertEqual(updated["total_item"], 5)
        updated = await self.edit(updated, items=[{"product_id":"p2", "qty":2}])
        self.assertEqual(await self.quantity(), 6)
        self.assertEqual(await self.quantity("p2"), 0)
        await self.service.operate(updated["id"], "cancel", "cancel", USER)
        self.assertEqual(await self.quantity("p2"), 2)
    async def test_edit_shortage_requires_confirmation_and_restores_stock(self):
        order = await self.create()
        with self.assertRaises(HTTPException): await self.edit(order, items=[{"product_id":"p1", "qty":10}])
        self.assertEqual(await self.quantity(), 2)
        updated = await self.edit(order, items=[{"product_id":"p1", "qty":10}], allow_waiting_stock=True)
        self.assertEqual(updated["status"], "waiting_for_stock")
        self.assertEqual(await self.quantity(), 6)
        self.assertEqual(updated["items"][0]["allocated_qty"], 0)
        self.assertEqual(updated["items"][0]["short_qty"], 4)
    async def test_interrupted_edit_recovers_without_duplicate_returns(self):
        order = await self.create()
        restore = self.service.restore
        async def interrupted(*args, **kwargs):
            await restore(*args, **kwargs)
            raise RuntimeError("Simulated interruption after durable return")
        self.service.restore = interrupted
        with self.assertRaises(HTTPException) as error:
            await self.edit(order, items=[{"product_id":"p1", "qty":5}])
        self.assertEqual(error.exception.status_code, 503)
        self.assertEqual(await self.quantity(), 6)
        self.service.restore = restore
        interrupted_order = await self.service.record(order["id"])
        pending = interrupted_order["pending_operation"]
        updated = await self.service.operate(order["id"], pending["id"], pending["kind"], USER)
        self.assertEqual(updated["status"], "ready")
        self.assertEqual(await self.quantity(), 1)
        self.assertEqual(updated["items"][0]["qty"], 5)
    async def test_edit_warehouse_restores_original_location(self):
        await self.db.bins.insert_one({"id":"nsw", "code":"SEC1-L1-B01", "warehouse_id":"NSW", "active":True})
        await self.db.stock.insert_one({"id":"nsw-stock", "product_id":"p1", "bin_id":"nsw", "warehouse_id":"NSW", "qty":8})
        order = await self.create()
        updated = await self.edit(order, warehouse_id="NSW")
        self.assertEqual(updated["warehouse_id"], "NSW")
        self.assertEqual((await self.db.stock.find_one({"id":"s1"}))["qty"], 6)
        self.assertEqual((await self.db.stock.find_one({"id":"nsw-stock"}))["qty"], 4)
    async def test_edit_retry_does_not_double_allocate(self):
        order = await self.create()
        body = EditIn(**draft(client_ref="edit-retry", expected_updated_at=order["updated_at"], items=[{"product_id":"p1", "qty":5}]))
        updated = await self.service.operate(order["id"], "edit_retry", "edit", USER, edit=body)
        again = await self.service.operate(order["id"], "edit_retry", "edit", USER, edit=body)
        self.assertEqual(updated["updated_at"], again["updated_at"])
        self.assertEqual(await self.quantity(), 1)
        await self.db.orders.update_one({"id":order["id"]}, {"$set":{"status":"dispatched"}})
        with self.assertRaises(HTTPException): await self.edit(again, notes="No")
    async def test_sequence_and_no_double_debit_on_retry(self):
        body=CreateIn(**draft(client_ref='same-request-ref'))
        a=await self.service.create(body,USER)
        b=await self.service.create(body,USER)
        self.assertEqual(a['manifest_id'],'0014');self.assertEqual(a['id'],b['id'])
        self.assertEqual(await self.quantity(),2)
        self.assertEqual(await self.db.movements.count_documents({}),1)
        c=await self.create(items=[{'product_id':'p2','qty':1}])
        self.assertEqual(c['manifest_id'],'0015')
    async def test_shortage_waits_without_deduction_then_fulfills_whole_order(self):
        lines=[{'product_id':'p1','qty':10},{'product_id':'p2','qty':3}]
        with self.assertRaises(HTTPException) as error: await self.create(items=lines)
        self.assertEqual(error.exception.status_code,409)
        self.assertEqual(await self.db.orders.count_documents({}),0)
        self.assertEqual(await self.quantity(),6)
        order=await self.create(items=lines,allow_waiting_stock=True)
        self.assertEqual(order['status'],'waiting_for_stock')
        self.assertEqual([line['remaining_qty'] for line in order['items']],[10,3])
        self.assertEqual([line['short_qty'] for line in order['items']],[4,1])
        self.assertEqual(await self.quantity(),6)
        self.assertEqual(await self.quantity('p2'),2)
        await self.db.stock.update_one({'id':'s1'},{'$inc':{'qty':5}})
        await self.db.stock.update_one({'id':'s2'},{'$inc':{'qty':1}})
        order=await self.service.operate(order['id'],'replenish1','allocate',USER)
        self.assertEqual(order['status'],'ready')
        self.assertEqual(await self.quantity(),1)
        await self.service.operate(order['id'],'replenish1','allocate',USER)
        self.assertEqual(await self.quantity(),1)
        await self.service.operate(order['id'],'cancel','cancel',USER)
        await self.service.operate(order['id'],'cancel','cancel',USER)
        self.assertEqual(await self.quantity(),11)
        self.assertEqual(await self.quantity('p2'),3)
    async def test_two_orders_cannot_oversell(self):
        orders=await asyncio.gather(self.create(allow_waiting_stock=True),self.create(allow_waiting_stock=True))
        self.assertEqual(await self.quantity(),2)
        self.assertEqual(sum(order['items'][0]['allocated_qty'] for order in orders),4)
        self.assertEqual(sorted(order['status'] for order in orders),['ready','waiting_for_stock'])
    async def test_concurrent_counter_and_duplicate_submit(self):
        await self.db.stock.update_one({'id':'s1'},{'$set':{'qty':100}})
        orders=await asyncio.gather(*(self.create() for _ in range(6)))
        self.assertEqual(sorted(o['manifest_id'] for o in orders),['0014','0015','0016','0017','0018','0019'])
        body=CreateIn(**draft(client_ref='duplicate-submit'))
        results=await asyncio.gather(*(self.service.create(body,USER) for _ in range(4)))
        self.assertEqual(len({r['id'] for r in results}),1)
        self.assertEqual(await self.quantity(),72)
    async def test_interrupted_allocation_resumes_without_double_debit(self):
        original=self.service.movement
        async def fail(*args,**kwargs): raise RuntimeError('simulated failure after stock debit')
        self.service.movement=fail
        with self.assertRaises(HTTPException): await self.create()
        order=await self.db.orders.find_one({})
        self.assertTrue(order['attention_required']);self.assertEqual(await self.quantity(),2)
        self.service.movement=original
        order=await self.service.operate(order['id'],'create','create',USER,False)
        self.assertEqual(order['status'],'ready');self.assertEqual(await self.quantity(),2)
        self.assertEqual(await self.db.movements.count_documents({}),1)
    async def test_interrupted_cancel_restores_only_once(self):
        order=await self.create()
        original=self.service.movement
        async def fail(*args,**kwargs): raise RuntimeError('simulated failure after restore')
        self.service.movement=fail
        with self.assertRaises(HTTPException): await self.service.operate(order['id'],'cancel','cancel',USER)
        self.assertEqual(await self.quantity(),6)
        self.service.movement=original
        order=await self.service.operate(order['id'],'cancel','cancel',USER)
        self.assertEqual(order['status'],'cancelled');self.assertEqual(await self.quantity(),6)
        self.assertEqual(await self.db.movements.count_documents({'type':'order_cancel'}),1)
    async def test_listing_column_sort_precedes_pagination(self):
        await self.db.orders.insert_many([{'id':f'sort-{n:03}', 'request_key':f'sort-{n:03}', 'order_number':f'ORD-{n:03}', 'warehouse_id':'QLD', 'status':'ready', 'created_at':stamp()} for n in range(55)])
        await self.db.orders.insert_one({'id':'other', 'request_key':'other', 'order_number':'ORD-999', 'warehouse_id':'NSW', 'status':'ready'})
        api=APIRouter()
        register_order_routes(api,self.db,lambda *a:lambda:USER,lambda u,w:w,lambda u,w:None,AsyncMock(),stamp)
        endpoint=next(route.endpoint for route in api.routes if route.path=='/orders' and 'GET' in route.methods)
        result=await endpoint(q='',warehouse_id='QLD',status='',page=2,sort='order_number',direction='desc',user=USER)
        self.assertEqual(result['total'],55)
        self.assertEqual([row['order_number'] for row in result['items']],['ORD-004','ORD-003','ORD-002','ORD-001','ORD-000'])
        self.assertFalse(result['has_more'])

    async def test_status_transition_does_not_debit_or_return_again(self):
        order=await self.create()
        api=APIRouter()
        register_order_routes(api,self.db,lambda *a:lambda:USER,lambda u,w:w,lambda u,w:None,AsyncMock(),stamp)
        endpoint=next(route.endpoint for route in api.routes if route.path=='/orders/{oid}/status')
        await endpoint(order['id'],StatusIn(status='dispatched'),USER)
        self.assertEqual(await self.quantity(),2)
        with self.assertRaises(HTTPException): await self.service.operate(order['id'],'cancel','cancel',USER)
        await endpoint(order['id'],StatusIn(status='completed'),USER)
        self.assertEqual(await self.quantity(),2)
    async def test_interrupted_rollback_never_restarts_allocation_before_restoring(self):
        allocate, restore = self.service.allocate, self.service.restore
        async def race(order, op, user):
            await self.db.stock.update_one({'id':'s2'},{'$set':{'qty':0}})
            return await allocate(order,op,user)
        async def interrupted_restore(*args, **kwargs):
            await restore(*args, **kwargs)
            raise RuntimeError('failure after rollback writes')
        self.service.allocate, self.service.restore = race, interrupted_restore
        with self.assertRaises(HTTPException):
            await self.create(items=[{'product_id':'p1','qty':4},{'product_id':'p2','qty':1}],allow_waiting_stock=True)
        order = await self.db.orders.find_one({})
        self.assertEqual(order['pending_operation']['phase'],'rollback')
        self.assertEqual(await self.quantity(),6)
        self.service.allocate, self.service.restore = allocate, restore
        order = await self.service.operate(order['id'],'create','create',USER,True)
        self.assertEqual(order['status'],'waiting_for_stock')
        self.assertEqual(await self.quantity(),6)
        await self.db.stock.update_one({'id':'s2'},{'$inc':{'qty':1}})
        order = await self.service.operate(order['id'],'new-delivery','allocate',USER)
        self.assertEqual(order['status'],'ready')
        self.assertEqual(await self.quantity(),2)
    async def test_stock_race_rolls_back_unconfirmed_short_order(self):
        original=self.service.allocate
        async def race(order,op,user):
            await self.db.stock.update_one({'id':'s1'},{'$set':{'qty':2}})
            return await original(order,op,user)
        self.service.allocate=race
        with self.assertRaises(HTTPException) as error: await self.create()
        self.assertEqual(error.exception.status_code,409)
        self.assertEqual(await self.quantity(),2)
        self.assertEqual((await self.db.orders.find_one({}))['status'],'aborted')

if __name__=='__main__': unittest.main()
