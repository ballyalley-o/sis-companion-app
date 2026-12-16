"""Real MongoDB regression tests in disposable databases only."""
import asyncio
import os
import unittest
import uuid
from types import SimpleNamespace
from fastapi import HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from domain.transfer.service import TransferService
from domain.transfer.schema import TransferDraft, Receipt, Cancel
from domain.transfer.stock import available_filter

class WarehouseTransferTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = AsyncIOMotorClient(os.environ['MONGO_URL'])
        self.db = self.client['test_warehouse_transfer_' + uuid.uuid4().hex]
        await self.db.stock.create_index([('product_id', 1), ('bin_id', 1)], unique=True)
        await self.db.movements.create_index('id', unique=True)
        await self.db.audit_logs.create_index('id', unique=True)
        await self.db.products.insert_one({'id': 'p', 'sku': 'TEST', 'name': 'Transfer test', 'unit': 'ea'})
        await self.db.bins.insert_many([{'id': 'a', 'code': 'SEC1-L1-B01', 'warehouse_id': 'QLD', 'active': True}, {'id': 'b', 'code': 'YARD', 'warehouse_id': 'NSW', 'active': True}])
        await self.db.rigs.insert_one({'id': 'rig21', 'number': 'LGN021'})
        await self.db.stock.insert_one({'id': 'stock-a', 'product_id': 'p', 'bin_id': 'a', 'warehouse_id': 'QLD', 'qty': 10})
        self.user = {'id': 'u', 'name': 'Operator', 'role': 'admin'}
        self.trip_reserved = 0
        self.service = self.build(self.db)

    def build(self, db):
        def ensure(user, wh):
            if user['role'] == 'manager' and user.get('warehouse_id') != wh:
                raise HTTPException(403, 'Wrong warehouse')
        async def reserved(pid, wh):
            rows = await self.db.stock.find({'product_id': pid, 'warehouse_id': wh}).to_list(100)
            return self.trip_reserved + sum(r.get('transfer_reserved', 0) for r in rows)
        return TransferService(db, ensure, lambda: '2026-12-13T01:00:00Z', lambda: uuid.uuid4().hex, reserved)

    def draft(self, **extra):
        return TransferDraft(**{'product_id': 'p', 'source_warehouse': 'QLD', 'source_bin': 'a', 'destination_warehouse': 'NSW', 'destination_bin': 'b', 'quantity': 6, 'method': 'delivery', 'person': 'Driver', 'vehicle_registration': 'ABC123', 'dispatch_date': '2026-12-13', 'expected_arrival': '2026-12-14', 'reason': 'Warehouse replenishment', 'client_ref': 'draft-reference', **extra})

    def receipt(self, **extra):
        return Receipt(**{'quantity': 6, 'expected_received': 0, 'received_by': 'Receiver', 'client_ref': 'receipt-reference', **extra})

    async def start(self):
        row = await self.service.create(self.draft(), self.user)
        await self.service.ready(row['id'], self.user)
        return await self.service.dispatch(row['id'], self.user)

    async def balance(self, bin_):
        return (await self.db.stock.find_one({'bin_id': bin_}) or {}).get('qty', 0)

    async def asyncTearDown(self):
        await self.client.drop_database(self.db.name)
        self.client.close()

    async def test_reserve_dispatch_receive_and_retry(self):
        row = await self.service.create(self.draft(), self.user)
        self.assertEqual(row['number'], 'TR-0001')
        self.assertEqual((await self.service.create(self.draft(), self.user))['id'], row['id'])
        self.assertEqual(await self.balance('a'), 10)
        await asyncio.gather(*[self.service.ready(row['id'], self.user) for _ in range(5)])
        self.assertEqual(await self.balance('a'), 10)
        stock = await self.db.stock.find_one({'bin_id': 'a'})
        self.assertEqual(stock['transfer_reserved'], 6)
        self.assertIsNone(await self.db.stock.find_one({'bin_id': 'a', **available_filter(5)}))
        await self.service.dispatch(row['id'], self.user)
        await self.service.dispatch(row['id'], self.user)
        self.assertEqual(await self.balance('a'), 4)
        self.assertEqual(await self.balance('b'), 0)
        await asyncio.gather(*[self.service.receive(row['id'], self.receipt(), self.user) for _ in range(5)])
        self.assertEqual(await self.balance('b'), 6)
        final = await self.service.get(row['id'], self.user)
        self.assertEqual(final['status'], 'received')
        self.assertEqual(final['received_quantity'], 6)
        moves = await self.db.movements.find({'delta': {'$ne': 0}}).to_list(20)
        self.assertEqual(len(moves), 2)
        self.assertEqual(sum(m['delta'] for m in moves), 0)
        self.assertTrue(all(m['ref']['id'] == row['id'] for m in moves))

    async def test_partial_receipt_and_discrepancy(self):
        row = await self.start()
        with self.assertRaises(HTTPException):
            await self.service.receive(row['id'], self.receipt(quantity=2), self.user)
        partial = await self.service.receive(row['id'], self.receipt(quantity=2, note='Four still on truck'), self.user)
        self.assertEqual(partial['status'], 'in_transit')
        self.assertEqual(partial['received_quantity'], 2)
        self.assertEqual(await self.balance('b'), 2)
        with self.assertRaises(HTTPException):
            await self.service.receive(row['id'], self.receipt(quantity=5, expected_received=2, client_ref='receipt-over-limit'), self.user)
        with self.assertRaises(HTTPException):
            await self.service.receive(row['id'], self.receipt(quantity=4, expected_received=0, client_ref='receipt-stale'), self.user)
        final = await self.service.receive(row['id'], self.receipt(quantity=4, expected_received=2, client_ref='receipt-second'), self.user)
        self.assertEqual(final['status'], 'received')
        self.assertEqual(await self.balance('b'), 6)

    async def test_dispatch_offers_empty_source_allocation_without_deleting_bin(self):
        from fastapi import APIRouter
        from domain.transfer.route import register_warehouse_transfer
        router=APIRouter()
        register_warehouse_transfer(router,self.db,lambda *args:lambda:self.user,lambda *args:None,lambda:'2026-12-16T01:00:00Z',lambda:uuid.uuid4().hex,lambda *args:None)
        endpoint=next(route.endpoint for route in router.routes if route.path.endswith('/dispatch'))
        row=await self.service.create(self.draft(quantity=10),self.user)
        await self.service.ready(row['id'],self.user)
        self.assertEqual(await self.balance('a'),10)
        result=await endpoint(row['id'],self.user)
        self.assertEqual(result['empty_source_allocation']['bin_id'],'a')
        self.assertEqual(result['status'],'in_transit')
        self.assertTrue((await self.db.bins.find_one({'id':'a'}))['active'])
        self.assertEqual(await self.balance('b'),0)
        await self.db.stock.update_one({'bin_id':'a'},{'$inc':{'qty':1}})
        retried=await endpoint(row['id'],self.user)
        self.assertIsNone(retried['empty_source_allocation'])

    async def test_townsville_receipt_credits_only_its_ledger(self):
        await self.db.bins.insert_one({'id':'town-bin','code':'YARD','warehouse_id':'TOWNSVILLE','active':True})
        row = await self.service.create(self.draft(destination_warehouse='TOWNSVILLE',destination_bin='town-bin'),self.user)
        await self.service.ready(row['id'],self.user)
        self.assertEqual(await self.balance('a'),10)
        self.assertEqual(await self.balance('town-bin'),0)
        await self.service.dispatch(row['id'],self.user)
        self.assertEqual(await self.balance('a'),4)
        self.assertEqual(await self.balance('town-bin'),0)
        await self.service.receive(row['id'],self.receipt(),self.user)
        self.assertEqual(await self.balance('town-bin'),6)
        self.assertEqual(await self.balance('b'),0)
        self.assertEqual(await self.balance('a'),4)

    async def test_ready_cancel_releases_without_changing_on_hand(self):
        row = await self.service.create(self.draft(), self.user)
        await self.service.ready(row['id'], self.user)
        for _ in range(2):
            await self.service.cancel(row['id'], Cancel(reason='No longer needed'), self.user)
        self.assertEqual(await self.balance('a'), 10)
        self.assertEqual((await self.db.stock.find_one({'bin_id': 'a'}))['transfer_reserved'], 0)
        with self.assertRaises(HTTPException):
            await self.service.dispatch(row['id'], self.user)

    async def test_scope_and_invalid_transition(self):
        source = {**self.user, 'role': 'manager', 'warehouse_id': 'QLD'}
        target = {**self.user, 'role': 'manager', 'warehouse_id': 'NSW'}
        row = await self.service.create(self.draft(), source)
        with self.assertRaises(HTTPException):
            await self.service.dispatch(row['id'], source)
        with self.assertRaises(HTTPException):
            await self.service.ready(row['id'], target)
        await self.service.ready(row['id'], source)
        await self.service.dispatch(row['id'], source)
        with self.assertRaises(HTTPException):
            await self.service.receive(row['id'], self.receipt(), source)
        with self.assertRaises(HTTPException):
            await self.service.cancel(row['id'], Cancel(reason='Too late now'), self.user)
        await self.service.receive(row['id'], self.receipt(), target)

    async def test_competing_reservations(self):
        one = await self.service.create(self.draft(), self.user)
        two = await self.service.create(self.draft(client_ref='different-transfer'), self.user)
        result = await asyncio.gather(self.service.ready(one['id'], self.user), self.service.ready(two['id'], self.user), return_exceptions=True)
        self.assertEqual(sum(isinstance(r, dict) for r in result), 1)
        self.assertEqual((await self.db.stock.find_one({'bin_id': 'a'}))['transfer_reserved'], 6)

    async def test_trip_reservation_protected(self):
        self.trip_reserved = 8
        row = await self.service.create(self.draft(), self.user)
        with self.assertRaises(HTTPException):
            await self.service.ready(row['id'], self.user)
        self.assertEqual(await self.balance('a'), 10)

    async def test_interrupted_receipt_resumes_without_double_credit(self):
        row = await self.start()
        original = self.service.event
        async def broken(*args, **kwargs):
            raise RuntimeError('History temporarily unavailable')
        self.service.event = broken
        with self.assertRaises(RuntimeError):
            await self.service.receive(row['id'], self.receipt(), self.user)
        self.assertEqual(await self.balance('b'), 6)
        self.service.event = original
        await self.service.resume()
        self.assertEqual(await self.balance('b'), 6)
        self.assertEqual((await self.service.get(row['id'], self.user))['status'], 'received')

    async def test_interrupted_dispatch_resumes_without_double_debit(self):
        row = await self.service.create(self.draft(), self.user)
        await self.service.ready(row['id'], self.user)
        original = self.service.event
        async def broken(*args, **kwargs): raise RuntimeError('Audit unavailable')
        self.service.event = broken
        with self.assertRaises(RuntimeError): await self.service.dispatch(row['id'], self.user)
        self.assertEqual(await self.balance('a'), 4)
        self.service.event = original
        await self.service.resume()
        self.assertEqual(await self.balance('a'), 4)
        self.assertEqual((await self.service.get(row['id'], self.user))['status'], 'in_transit')

    async def test_methods_validation_and_conflicting_reference(self):
        for values in [{'vehicle_registration': ''}, {'method': 'freight', 'freight_company': 'Carrier'}, {'method': 'rig_pickup'}, {'expected_arrival': '2026-12-01'}]:
            with self.assertRaises(ValueError): self.draft(**values)
        row = await self.service.create(self.draft(method='rig_pickup', rig_id='rig21'), self.user)
        self.assertEqual(row['rig_number'], 'LGN021')
        with self.assertRaises(HTTPException): await self.service.create(self.draft(quantity=2), self.user)
        with self.assertRaises(HTTPException): await self.service.create(self.draft(method='rig_pickup', rig_id='missing', client_ref='missing-rig-ref'), self.user)

    async def test_order_cannot_allocate_transfer_reservation(self):
        from order_api import OrderService
        row = await self.service.create(self.draft(), self.user)
        await self.service.ready(row['id'], self.user)
        async def audit(*args): pass
        service = OrderService(self.db, audit, lambda: '2026-12-13T01:00:00Z')
        order = {'id': 'order1', 'warehouse_id': 'QLD', 'manifest_id': '0014', 'items': [{'product_id': 'p', 'sku': 'TEST', 'name': 'Transfer test', 'qty': 8}]}
        lines, allocations = await service.allocate(order, 'allocate1', self.user)
        self.assertEqual(lines[0]['allocated_qty'], 4)
        self.assertEqual((await self.db.stock.find_one({'bin_id': 'a'}))['qty'], 6)
        await self.service.dispatch(row['id'], self.user)
        self.assertEqual(await self.balance('a'), 0)

    async def test_http_scope_and_transport_validation(self):
        import httpx
        from fastapi import FastAPI, APIRouter, Depends
        from domain.transfer.route import register_warehouse_transfer
        actor = {**self.user, 'role': 'manager', 'warehouse_id': 'QLD'}
        async def current(): return actor
        def roles(*allowed):
            async def guard(user=Depends(current)):
                if user['role'] not in allowed: raise HTTPException(403)
                return user
            return guard
        router=APIRouter()
        def ensure(user, wh):
            if user['role']=='manager' and user.get('warehouse_id')!=wh: raise HTTPException(403)
        async def reserved(*args): return 0
        register_warehouse_transfer(router,self.db,roles,ensure,lambda:'2026-12-13T01:00:00Z',lambda:uuid.uuid4().hex,reserved)
        app=FastAPI();app.include_router(router)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test') as client:
            response=await client.get('/stock-transfer/destination-bin',params={'warehouse_id':'NSW'})
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.json()[0]['id'],'b')
            invalid=self.draft().model_dump(mode='json');invalid['vehicle_registration']=''
            self.assertEqual((await client.post('/stock-transfer',json=invalid)).status_code,422)
            created=await client.post('/stock-transfer',json=self.draft().model_dump(mode='json'))
            self.assertEqual(created.status_code,200)
            identity=created.json()['id']
            actor['warehouse_id']='NSW'
            self.assertEqual((await client.post(f'/stock-transfer/{identity}/ready')).status_code,403)
            self.assertEqual((await client.get('/stock-transfer',params={'product_id':'p'})).json()['total'],1)
            actor['role']='driller'
            self.assertEqual((await client.post('/stock-transfer',json=self.draft().model_dump(mode='json'))).status_code,403)
