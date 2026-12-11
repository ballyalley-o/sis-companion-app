"""Equipment reference galleries are private uploads, separate from condition evidence."""
import os
import unittest
import uuid
from unittest.mock import AsyncMock, patch
from fastapi import APIRouter, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from equipment_reference import ReferencePhotoIn, reference_paths, register_reference_photos
import server

class ReferenceTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client=AsyncIOMotorClient(os.environ['MONGO_URL'])
        self.db=self.client['test_equipment_reference_'+uuid.uuid4().hex]
        self.user={'id':'u','name':'Test admin','role':'admin','warehouse_id':None}
        await self.db.files.insert_many([{'storage_path':path,'owner_id':'u','is_deleted':False,'content_type':'image/jpeg'} for path in ['one.jpg','two.jpg','three.jpg']])
        self.patches=[patch.object(server,'db',self.db),patch.object(server,'audit',AsyncMock())]
        for item in self.patches:item.start()
        router=APIRouter()
        register_reference_photos(router,self.db,server.roles,server.ensure_wh_access,AsyncMock(),server.iso)
        self.save=router.routes[0].endpoint
    async def asyncTearDown(self):
        await self.client.drop_database(self.db.name)
        self.client.close()
        for item in reversed(self.patches):item.stop()
    async def create(self,**values):
        return await server.create_equipment(server.EquipmentIn(code='TRAILER-TEST',name='Trailer',category='Trailer',warehouse_id='QLD',reference_photos=values.pop('reference_photos',['one.jpg','two.jpg']),kit_contents=['Spare wheel','Coupling lock'],**values),self.user)
    async def test_generated_serial_and_quantity_kit(self):
        result=await self.create(generate_serial=True,track_registration=False,track_service=False,kit_items=[{'name':'Pressure hose','quantity':3}])
        self.assertTrue(result['serial_number'].startswith('SIS-EQ-'))
        self.assertEqual(result['serial_source'],'internal')
        self.assertEqual(result['kit_items'],[{'name':'Pressure hose','quantity':3}])
        self.assertEqual(result['kit_contents'],['Pressure hose'])
        self.assertFalse(result['track_registration'])
        self.assertFalse(result['track_service'])
    async def test_create_preserves_measurement_separate_from_piece_count(self):
        result=await self.create(kit_items=[{'name':'Hose','quantity':2,'measurement_value':1.5,'measurement_unit':'m'}])
        stored=await self.db.equipment.find_one({'id':result['id']})
        self.assertEqual(stored['kit_items'],[{'name':'Hose','quantity':2,'measurement_value':1.5,'measurement_unit':'m'}])

    async def test_preview_serial_saves_exact_value_and_shortage(self):
        from equipment_setup import preview_serial, kit_shortage
        preview=preview_serial(self.user['id'],server.JWT_SECRET)
        result=await self.create(generate_serial=True,serial_number=preview['serial_number'],serial_reference_token=preview['serial_reference_token'],kit_items=[{'name':'Hose','quantity':3,'missing_quantity':1,'missing_note':'One hose missing'}])
        self.assertEqual(result['serial_number'],preview['serial_number'])
        self.assertEqual(kit_shortage(result)['kit_missing_total'],1)
    async def test_create_multiple_photos_and_contents(self):
        result=await self.create()
        self.assertEqual(result['reference_photos'],['one.jpg','two.jpg'])
        self.assertEqual(result['photo_path'],'one.jpg')
        self.assertEqual(result['kit_contents'],['Spare wheel','Coupling lock'])
    async def test_reject_unowned_deleted_non_image_and_duplicates(self):
        await self.db.files.insert_many([{'storage_path':'other.jpg','owner_id':'other','is_deleted':False,'content_type':'image/jpeg'},{'storage_path':'deleted.jpg','owner_id':'u','is_deleted':True,'content_type':'image/jpeg'},{'storage_path':'file.pdf','owner_id':'u','is_deleted':False,'content_type':'application/pdf'}])
        for path in ['other.jpg','deleted.jpg','file.pdf','missing.jpg']:
            with self.assertRaises(HTTPException): await self.create(reference_photos=[path])
        self.assertEqual(await self.db.equipment.count_documents({}),0)
        for paths in [['one.jpg','one.jpg'],[str(i) for i in range(13)]]:
            with self.assertRaises(ValueError): ReferencePhotoIn(paths=paths)
    async def test_append_remove_and_stale_edit(self):
        equipment=await self.create()
        await self.save(equipment['id'],ReferencePhotoIn(paths=['two.jpg','three.jpg'],expected_paths=['one.jpg','two.jpg']),self.user)
        result=await self.db.equipment.find_one({'id':equipment['id']})
        self.assertEqual(result['photo_path'],'two.jpg')
        self.assertEqual(result['reference_photos'],['two.jpg','three.jpg'])
        with self.assertRaises(HTTPException): await self.save(equipment['id'],ReferencePhotoIn(paths=[],expected_paths=['one.jpg']),self.user)
        await self.save(equipment['id'],ReferencePhotoIn(paths=[],expected_paths=['two.jpg','three.jpg']),self.user)
        self.assertEqual(reference_paths(await self.db.equipment.find_one({'id':equipment['id']})),[])
        self.assertEqual(await self.db.files.count_documents({}),3,'Removing reference must not erase stored evidence files')
    async def test_legacy_cover_is_retained(self):
        await self.db.equipment.insert_one({'id':'legacy','photo_path':'legacy.jpg','warehouse_id':'QLD'})
        await self.save('legacy',ReferencePhotoIn(paths=['legacy.jpg','one.jpg'],expected_paths=['legacy.jpg']),self.user)
        self.assertEqual(reference_paths(await self.db.equipment.find_one({'id':'legacy'})),['legacy.jpg','one.jpg'])

    async def test_signout_keeps_reference_snapshot_separate_from_condition_photos(self):
        equipment=await self.create()
        body=server.CheckoutIn(driller_name='Collector',rig_number='Rig 1',condition='good',collector_signature=[[(10,10),(40,60)]],contents_confirmed=True,kit_checklist=[{'name':name,'status':'present','reviewed':True} for name in equipment['kit_contents']])
        with patch.object(server,'next_record_number',AsyncMock(return_value='0099')):
            loan=await server.checkout(equipment['id'],body,self.user)
        self.assertEqual(loan['reference_photos_at_checkout'],['one.jpg','two.jpg'])
        self.assertEqual(loan['checkout_photos'],[])
        await self.save(equipment['id'],ReferencePhotoIn(paths=['three.jpg'],expected_paths=['one.jpg','two.jpg']),self.user)
        saved=await self.db.equipment_loans.find_one({'id':loan['id']})
        self.assertEqual(saved['reference_photos_at_checkout'],['one.jpg','two.jpg'])

    async def test_measured_amount_survives_collection_and_return(self):
        equipment=await self.create(kit_items=[{'name':'Hose','quantity':7.5,'quantity_mode':'measurement','measurement_unit':'m'}])
        check={'name':'Hose','quantity_mode':'measurement','measurement_unit':'m','expected_quantity':7.5,'counted_quantity':7.5,'status':'present','reviewed':True}
        body=server.CheckoutIn(driller_name='Collector',rig_number='Rig 1',condition='good',collector_signature=[[(10,10),(40,60)]],contents_confirmed=True,kit_checklist=[check])
        with patch.object(server,'next_record_number',AsyncMock(return_value='0099')):
            loan=await server.checkout(equipment['id'],body,self.user)
            # A registry change cannot change the saved amount expected on return.
            await self.db.equipment.update_one({'id':equipment['id']},{'$set':{'kit_items':[{'name':'Hose','quantity':20,'quantity_mode':'measurement','measurement_unit':'ft'}]}})
            await server.return_equipment(equipment['id'],server.ReturnIn(condition='good',contents_confirmed=True,kit_checklist=[{**check,'counted_quantity':7.25,'status':'missing'}],missing_items_damage='0.25 m short'),self.user)
        saved=await self.db.equipment_loans.find_one({'id':loan['id']})
        self.assertEqual(saved['checkout_kit_checklist'][0]['counted_quantity'],7.5)
        self.assertEqual(saved['return_kit_checklist'][0]['counted_quantity'],7.25)
        self.assertEqual(saved['return_kit_checklist'][0]['measurement_unit'],'m')
        self.assertEqual((await self.db.equipment.find_one({'id':equipment['id']}))['status'],'maintenance')

    async def test_create_stores_equipment_nickname(self):
        equipment=await self.create(nickname=' Packer blue ')
        self.assertEqual(equipment['nickname'],'Packer blue')
        self.assertEqual((await self.db.equipment.find_one({'id':equipment['id']}))['nickname'],'Packer blue')

    async def test_multiple_nicknames_created_and_primary_mirrored(self):
        equipment=await self.create(nicknames=[' Blue kit ','Transport kit','blue kit'])
        self.assertEqual(equipment['nicknames'],['Blue kit','Transport kit'])
        self.assertEqual(equipment['nickname'],'Blue kit')
