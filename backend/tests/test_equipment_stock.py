"""Only generated local test databases are used; no application data is touched."""
import os
import uuid
import asyncio
import unittest
from datetime import datetime, timezone
from urllib.parse import urlparse
from unittest.mock import AsyncMock
from fastapi import HTTPException
from pydantic import BaseModel, ValidationError
from equipment_stock import EquipmentStock, StockAssembly
from equipment_setup import KitContent

class Body(StockAssembly):
    kit_items: list[KitContent]
    code: str = 'KIT'

def stamp(): return datetime.now(timezone.utc).isoformat()

def body(count=3, second=False, **extra):
    rows=[{'name':'Hose','stock_product_id':'p1','quantity':count}]
    sources=[{'name':'Hose','product_id':'p1','bin_id':'b1'}]
    if second:
        rows.append({'name':'Clamp','stock_product_id':'p2','quantity':4})
        sources.append({'name':'Clamp','product_id':'p2','bin_id':'b2'})
    return Body(kit_items=rows,stock_issues=sources,client_ref=uuid.uuid4().hex,confirm_stock_issue=True,**extra)

USER={'id':'admin','name':'Admin'}

class SchemaTest(unittest.TestCase):
    def test_confirmation_and_reference_required(self):
        with self.assertRaises(ValidationError):
            Body(kit_items=[],stock_issues=[{'name':'Hose','product_id':'p1','bin_id':'b1'}])
        Body(kit_items=[])

@unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'),'Set explicit local test Mongo URL')
class EquipmentStockTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        uri=os.environ['ORDER_TEST_MONGO_URL']
        assert urlparse(uri).hostname in ('mongo','localhost','127.0.0.1')
        self.client=AsyncIOMotorClient(uri)
        self.db=self.client['test_sis_kit_'+uuid.uuid4().hex]
        await self.db.equipment.create_index('id',unique=True)
        await self.db.equipment.create_index('code',unique=True)
        await self.db.stock.create_index([('product_id',1),('bin_id',1)],unique=True)
        await self.db.movements.create_index('id',unique=True)
        await self.db.products.insert_many([{'id':'p1','name':'Hose','sku':'H1','unit':'ea'},{'id':'p2','name':'Clamp','sku':'C1','unit':'ea'}])
        await self.db.bins.insert_many([{'id':'b1','code':'SEC1-L1-B01','warehouse_id':'QLD','active':True},{'id':'b2','code':'SEC1-L1-B02','warehouse_id':'QLD','active':True}])
        await self.db.stock.insert_many([{'id':'s1','product_id':'p1','bin_id':'b1','warehouse_id':'QLD','qty':10,'transfer_reserved':2},{'id':'s2','product_id':'p2','bin_id':'b2','warehouse_id':'QLD','qty':3}])
        self.service=EquipmentStock(self.db,stamp)
    async def asyncTearDown(self):
        assert self.db.name.startswith('test_sis_kit_') and self.db.name!=os.environ.get('DB_NAME')
        await self.client.drop_database(self.db.name)
        self.client.close()
    def candidate(self, request, **extra):
        return {'id':uuid.uuid4().hex,'code':request.code,'name':'Kit','warehouse_id':'QLD','status':'available','current_loan_id':None,'kit_items':[item.record() for item in request.kit_items],'kit_contents':[item.name for item in request.kit_items],**extra}
    async def qty(self, pid='p1'):
        return (await self.db.stock.find_one({'product_id':pid}))['qty']
    async def test_create_and_replay_keeps_stock_and_history_once(self):
        request=body()
        doc=await self.service.save(request,USER,'create',self.candidate(request))
        self.assertEqual(await self.qty(),7)
        self.assertEqual(doc['kit_items'][0]['stock_issued_quantity'],3)
        self.assertEqual(doc['kit_items'][0]['stock_bin_code'],'SEC1-L1-B01')
        replay=await self.service.resume(request,USER,'create')
        self.assertEqual(doc['id'],replay['id'])
        self.assertEqual(await self.qty(),7)
        self.assertEqual(await self.db.movements.count_documents({}),1)
        self.assertEqual(await self.db.audit_logs.count_documents({}),2)
        row=await self.db.movements.find_one({})
        self.assertEqual(row['delta'],-3)
        self.assertEqual(row['ref'],{'type':'equipment','id':doc['id']})
        changed=request.model_copy(update={'code':'DIFFERENT'})
        with self.assertRaises(HTTPException): await self.service.resume(changed,USER,'create')
    async def test_later_shortage_restores_prior_debit(self):
        request=body(second=True)
        with self.assertRaises(HTTPException) as failed:
            await self.service.save(request,USER,'create',self.candidate(request))
        self.assertTrue(failed.exception.detail['stock_issue_cancelled'])
        self.assertEqual(await self.qty(),10)
        self.assertEqual(await self.qty('p2'),3)
        self.assertEqual(await self.db.equipment.count_documents({}),0)
        movements=await self.db.movements.find({}).to_list(10)
        self.assertEqual(sum(row['delta'] for row in movements),0)
        with self.assertRaises(HTTPException): await self.service.resume(request,USER,'create')
        self.assertEqual(await self.qty(),10)
    async def test_reservations_are_protected(self):
        with self.assertRaises(HTTPException):
            await self.service.save(body(9),USER,'create',self.candidate(body(9)))
        self.assertEqual(await self.qty(),10)
        self.assertEqual((await self.db.stock.find_one({'product_id':'p1'}))['transfer_reserved'],2)
    async def test_interruption_after_debit_retries_without_second_debit(self):
        request=body()
        original=self.service.movement
        self.service.movement=AsyncMock(side_effect=RuntimeError('interrupted'))
        with self.assertRaises(RuntimeError): await self.service.save(request,USER,'create',self.candidate(request))
        self.assertEqual(await self.qty(),7)
        self.service.movement=original
        await self.service.resume(request,USER,'create')
        self.assertEqual(await self.qty(),7)
        self.assertEqual(await self.db.equipment.count_documents({}),1)
        self.assertEqual(await self.db.movements.count_documents({}),1)
    async def test_existing_kit_new_content_and_replay_preserve_later_edits(self):
        old={'id':'kit','code':'KIT','name':'Kit','warehouse_id':'QLD','status':'available','current_loan_id':None,'kit_items':[{'name':'Manual tool','quantity':1}],'kit_contents':['Manual tool']}
        await self.db.equipment.insert_one(dict(old))
        request=body()
        candidate=self.candidate(request,id='kit',kit_items=old['kit_items']+[item.record() for item in request.kit_items],kit_contents=['Manual tool','Hose'])
        result=await self.service.save(request,USER,'kit',candidate,previous=old)
        self.assertEqual(len(result['kit_items']),2)
        self.assertIsNone(result['stock_operation_id'])
        await self.db.equipment.update_one({'id':'kit'},{'$set':{'name':'Later edit'}})
        replay=await self.service.resume(request,USER,'kit')
        self.assertEqual(replay['name'],'Later edit')
        self.assertEqual(await self.qty(),7)
    async def test_duplicate_code_rolls_back(self):
        await self.db.equipment.insert_one({'id':'other','code':'KIT'})
        request=body()
        with self.assertRaises(HTTPException): await self.service.save(request,USER,'create',self.candidate(request))
        self.assertEqual(await self.qty(),10)
        self.assertEqual(await self.db.equipment.count_documents({}),1)
    async def test_invalid_warehouse_and_units_make_no_debit(self):
        request=body()
        with self.assertRaises(HTTPException): await self.service.save(request,USER,'create',self.candidate(request,warehouse_id='NSW'))
        await self.db.products.update_one({'id':'p1'},{'$set':{'unit':'m'}})
        with self.assertRaises(HTTPException): await self.service.save(request,USER,'create',self.candidate(request))
        measured=body(); measured.kit_items[0].quantity_mode='measurement'; measured.kit_items[0].measurement_unit='cm'
        with self.assertRaises(HTTPException): await self.service.save(measured,USER,'create',self.candidate(measured))
        self.assertEqual(await self.qty(),10)
    async def test_fractional_measurement_and_missing_quantity(self):
        await self.db.products.update_one({'id':'p1'},{'$set':{'unit':'m'}})
        request=body(); item=request.kit_items[0]
        item.quantity=3.5; item.quantity_mode='measurement'; item.measurement_unit='m';item.missing_quantity=.5;item.missing_note='Short hose'
        result=await self.service.save(request,USER,'create',self.candidate(request))
        self.assertEqual(await self.qty(),7)
        self.assertEqual(result['kit_items'][0]['quantity'],3.5)
        self.assertEqual(result['kit_items'][0]['stock_issued_quantity'],3)
    async def test_concurrent_different_kits_cannot_oversell(self):
        one,two=body(6,code='ONE'),body(6,code='TWO')
        results=await asyncio.gather(self.service.save(one,USER,'create',self.candidate(one)),self.service.save(two,USER,'create',self.candidate(two)),return_exceptions=True)
        self.assertEqual(sum(isinstance(row,dict) for row in results),1)
        self.assertEqual(await self.qty(),4)

    async def test_interrupted_rollback_retries_without_double_credit(self):
        request=body(second=True)
        original=self.service.movement
        async def interrupt(doc,index,line,delta,kind):
            if kind=='kit_issue_rollback': raise RuntimeError('interrupted rollback')
            return await original(doc,index,line,delta,kind)
        self.service.movement=interrupt
        with self.assertRaises(RuntimeError): await self.service.save(request,USER,'create',self.candidate(request))
        self.assertEqual(await self.qty(),10)
        self.service.movement=original
        with self.assertRaises(HTTPException): await self.service.resume(request,USER,'create')
        self.assertEqual(await self.qty(),10)
        self.assertEqual(sum(row['delta'] for row in await self.db.movements.find({}).to_list(10)),0)

    async def test_stale_worker_cannot_rollback_completed_assembly(self):
        request=body()
        await self.service.save(request,USER,'create',self.candidate(request))
        doc=await self.db.equipment_stock.find_one({})
        doc['lease_token']='old-worker'
        with self.assertRaises(HTTPException): await self.service.fail(doc,'stale worker')
        self.assertEqual(await self.qty(),7)
        self.assertEqual((await self.db.equipment_stock.find_one({}))['state'],'completed')

    async def test_signed_out_or_archived_kit_cannot_receive_stock(self):
        for extra in ({'current_loan_id':'loan','status':'checked_out'},{'archived':True}):
            request=body()
            old=self.candidate(request,kit_items=[],kit_contents=[],**extra)
            await self.db.equipment.insert_one(dict(old))
            candidate={**old,'kit_items':[item.record() for item in request.kit_items]}
            with self.assertRaises(HTTPException): await self.service.save(request,USER,old['id'],candidate,previous=old)
            self.assertEqual(await self.qty(),10)
            await self.db.equipment.delete_one({'id':old['id']})
