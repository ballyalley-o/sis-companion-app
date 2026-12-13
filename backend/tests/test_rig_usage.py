"""Rig analytics use disposable MongoDB databases and never modify movement history."""
import os
import uuid
import unittest
from datetime import date
from fastapi import HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from domain.usage.report import UsageReport
from domain.usage.period import period_window

class PeriodTest(unittest.TestCase):
    def test_calendar_period(self):
        self.assertEqual(period_window('week', date(2026, 12, 13)), (date(2026, 12, 7), date(2026, 12, 14)))
        self.assertEqual(period_window('month', date(2026, 12, 13)), (date(2026, 12, 1), date(2027, 1, 1)))
        self.assertEqual(period_window('month', date(2024, 2, 15)), (date(2024, 2, 1), date(2024, 3, 1)))
        self.assertEqual(period_window('year', date(2026, 12, 13)), (date(2026, 1, 1), date(2027, 1, 1)))

class RigUsageTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = AsyncIOMotorClient(os.environ['MONGO_URL'])
        self.db = self.client['test_rig_usage_' + uuid.uuid4().hex]
        await self.db.rigs.insert_many([{'id':'rig21','number':'LGN021','previous_numbers':['RIG-21'],'warehouse_id':'QLD'}, {'id':'rig22','number':'LGN022','warehouse_id':'NSW'}])
        await self.db.products.insert_many([{'id':'p','name':'PVC screen','sku':'PVC1','unit':'ea'}, {'id':'hose','name':'Hose','sku':'H1','unit':'m'}])
        self.user={'role':'admin'}
        def scope(user, wh):
            if user['role']=='manager':
                if wh and wh!=user['warehouse_id']: raise HTTPException(403)
                return user['warehouse_id']
            return wh
        self.report=UsageReport(self.db, scope)

    async def asyncTearDown(self):
        await self.client.drop_database(self.db.name)
        self.client.close()

    async def movement(self, **extra):
        await self.db.movements.insert_one({'id':uuid.uuid4().hex,'type':'request_take','warehouse_id':'QLD','rig_id':'rig21','rig_number':'LGN021','product_id':'p','product_name':'PVC screen','sku':'PVC1','unit':'ea','delta':-10,'at':'2026-12-01T00:00:00Z',**extra})

    async def build(self, **extra):
        return await self.report.build(extra.pop('user',self.user), extra.pop('period','month'),extra.pop('anchor',date(2026,12,13)),**extra)

    async def test_net_issued_exclusions_aliases_and_zero_filled_trend(self):
        await self.movement()
        await self.movement(rig_id=None,rig_number='RIG-21',delta=-4)
        await self.movement(type='request_return',delta=3)
        for kind in ('transfer_out','transfer_dispatch','order_allocate','count_adjust','receive'):
            await self.movement(type=kind,delta=-999)
        await self.movement(rig_id=None,rig_number='',delta=-2)
        result=await self.build()
        self.assertEqual(result['ranking'][0]['rig'],'LGN021')
        self.assertEqual(result['ranking'][0]['issued'],14)
        self.assertEqual(result['ranking'][0]['returned'],3)
        self.assertEqual(result['ranking'][0]['net'],11)
        self.assertEqual(result['summary']['unassigned_lines'],1)
        self.assertEqual(len(result['trend']),31)
        self.assertEqual(result['trend'][1]['issued'],0)
        self.assertFalse(result['pricing']['available'])
        self.assertEqual(await self.db.movements.count_documents({}),9)

    async def test_brisbane_boundary(self):
        await self.movement(at='2026-11-30T13:59:59Z',delta=-100)
        await self.movement(at='2026-11-30T14:00:00Z',delta=-2)
        await self.movement(at='2026-12-31T13:59:59Z',delta=-3)
        await self.movement(at='2026-12-31T14:00:00Z',delta=-200)
        result=await self.build()
        self.assertEqual(result['ranking'][0]['issued'],5)
        self.assertEqual(result['trend'][0]['issued'],2)
        self.assertEqual(result['trend'][-1]['issued'],3)

    async def test_dispatched_rig_orders_once_at_dispatch_not_allocation(self):
        await self.db.orders.insert_many([{'id':'order1','recipient_type':'rig','rig_number':'RIG-21','warehouse_id':'QLD','status':'completed','dispatched_at':'2026-12-05T00:00:00Z','completed_at':'2026-12-06T00:00:00Z','items':[{'product_id':'p','name':'PVC screen','sku':'PVC1','qty':7,'unit':'ea'}]}, {'id':'pending','recipient_type':'rig','rig_number':'LGN021','warehouse_id':'QLD','status':'ready','items':[{'product_id':'p','qty':99}]}])
        await self.movement(type='order_allocate',delta=-7)
        result=await self.build()
        self.assertEqual(result['ranking'][0]['issued'],7)
        self.assertEqual(result['trend'][4]['issued'],7)
        self.assertEqual(result['summary']['movement_lines'],1)

    async def test_units_never_combined_and_negative_net_retained(self):
        await self.movement(type='request_return',delta=12)
        await self.movement(product_id='hose',product_name='Hose',unit='m',delta=-5)
        result=await self.build(product_id='p')
        self.assertEqual(result['ranking'][0]['net'],-12)
        self.assertEqual(len(result['detail']),2)
        await self.movement(unit='box',delta=-2)
        result=await self.build(product_id='p')
        self.assertTrue(result['mixed_units'])
        self.assertEqual(result['ranking'],[])

    async def test_region_and_rig_filter(self):
        await self.movement()
        await self.movement(rig_id='rig22',rig_number='LGN022',warehouse_id='NSW',delta=-30)
        qld=await self.build(user={'role':'manager','warehouse_id':'QLD'})
        self.assertEqual(qld['summary']['rig_count'],1)
        self.assertEqual(qld['ranking'][0]['issued'],10)
        with self.assertRaises(HTTPException):
            await self.build(user={'role':'manager','warehouse_id':'QLD'},warehouse='NSW')
        filtered=await self.build(rig_id='rig22')
        self.assertEqual(filtered['summary']['rig_count'],1)
        self.assertEqual(filtered['ranking'][0]['rig'],'LGN022')

    async def test_http_access_and_input_validation(self):
        import httpx
        from fastapi import APIRouter, Depends, FastAPI
        from domain.usage.route import register_usage
        actor={'role':'admin'}
        async def current():return actor
        def roles(*allowed):
            async def guard(user=Depends(current)):
                if user['role'] not in allowed:raise HTTPException(403)
                return user
            return guard
        router=APIRouter();register_usage(router,self.db,roles,lambda user, wh: wh)
        app=FastAPI();app.include_router(router)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test') as client:
            self.assertEqual((await client.get('/reports/rig-usage',params={'anchor':'bad'})).status_code,422)
            self.assertEqual((await client.get('/reports/rig-usage',params={'period':'decade'})).status_code,422)
            self.assertEqual((await client.get('/reports/rig-usage',params={'anchor':'2026-12-13'})).status_code,200)
            actor['role']='driller'
            self.assertEqual((await client.get('/reports/rig-usage')).status_code,403)

    async def test_approved_request_counted_once_despite_retry_artifacts(self):
        await self.db.stock_requests.insert_many([{'id':'approved1','type':'take','status':'approved','warehouse_id':'QLD','rig_id':'rig21','rig_number':'LGN021','decided_at':'2026-12-02T00:00:00Z','items':[{'product_id':'p','name':'PVC screen','sku':'PVC1','qty':5,'unit':'ea'}]}, {'id':'pending1','type':'take','status':'pending','warehouse_id':'QLD','rig_id':'rig21','decided_at':'2026-12-02T00:00:00Z','items':[{'product_id':'p','qty':100}]}])
        await self.movement(ref={'type':'request','id':'approved1'},delta=-5)
        await self.movement(ref={'type':'request','id':'approved1'},delta=-5)
        await self.movement(ref={'type':'request','id':'pending1'},delta=-100)
        result=await self.build()
        self.assertEqual(result['ranking'][0]['issued'],5)
        self.assertEqual(result['summary']['movement_lines'],1)

    async def test_year_trend_and_ambiguous_legacy_number(self):
        await self.movement(at='2026-01-10T00:00:00Z',delta=-2)
        await self.movement(at='2026-12-10T00:00:00Z',delta=-4)
        result=await self.build(period='year')
        self.assertEqual(len(result['trend']),12)
        self.assertEqual(result['trend'][0]['issued'],2)
        self.assertEqual(result['trend'][-1]['issued'],4)
        await self.db.rigs.update_one({'id':'rig22'},{'$set':{'previous_numbers':['RIG-21']}})
        await self.movement(rig_id=None,rig_number='RIG-21',delta=-3)
        result=await self.build()
        self.assertTrue(any(row['rig_id']=='legacy:RIG-21' for row in result['detail']))
        self.assertEqual(next(row['issued'] for row in result['detail'] if row['rig_id']=='rig21'),4)
