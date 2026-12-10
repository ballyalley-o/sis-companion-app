"""Identity/date rules and a real isolated Mongo import/backup rehearsal."""
import os
import tempfile
import unittest
import uuid
from pathlib import Path
from datetime import datetime
from equipment_compliance import legion_code, name_code, compliance_indicator
from equipment_registry import RegistryField
from maintenance.import_asset import read_asset, backup_database, plan_import, apply_import, restore_backup
from openpyxl import Workbook
from pymongo import MongoClient

class ComplianceTest(unittest.TestCase):
    def test_internal_category_code(self):
        for kind, identifier, code in [('rig','R21','LGN021'),('vehicle','V57','LGN157'),('rod presenter','RP03','LGN203'),('compressor','C04','LGN304'),('vac unit','NDD10','LGN410'),('telehandler','V502','LGN502')]:
            self.assertEqual(legion_code(kind,identifier),code)
        self.assertIsNone(legion_code('trailer','T03'))
        with self.assertRaises(ValueError): legion_code('telehandler','ND404')
        self.assertEqual(name_code('Satellite Kit'),'SATELLITE-KIT')
    def test_indicator_and_date_validation(self):
        self.assertTrue(compliance_indicator({'maintenance_status':'Service overdue'},'2026-12-10')['service_overdue'])
        self.assertTrue(compliance_indicator({'next_service_date':'2026-12-07','registration_expiry':'2026-12-09'},'2026-12-10')['registration_expired'])
        self.assertFalse(compliance_indicator({'next_service_date':'2026-12-10'},'2026-12-10')['service_overdue'])
        with self.assertRaises(ValueError): RegistryField(registration_expiry='2026-02-30')
    def workbook(self, path):
        w=Workbook();s=w.active
        s.append(['Plant and Equipment Type','Identifier','Compliance','Status','Rego Expiry','Engine No,  VIN/Chassis #','Maintenance Status'])
        s.append(['Rig','R21','Drill Rig','Active',datetime(2027,1,1),'VIN21','Fit for use'])
        t=w.create_sheet('Extra');t.append(list(s.values)[0]);t.append(['Rig','R21','Drill Rig','Active',None,'OTHER','Service overdue'])
        w.save(path)
    def test_source_duplicate_preserves_primary(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'source.xlsx';self.workbook(p)
            rows,warnings=read_asset(p,'QLD')
            self.assertEqual(len(rows),1);self.assertEqual(len(warnings),1)
            self.assertEqual(rows[0]['serial_number'],'VIN21')
            self.assertEqual(rows[0]['registration_expiry'],'2027-01-01')
    @unittest.skipUnless(os.environ.get('ORDER_TEST_MONGO_URL'),'isolated Mongo rehearsal requires local test URL')
    def test_backup_import_and_repeat_keep_rig_identity(self):
        from urllib.parse import urlparse
        uri=os.environ['ORDER_TEST_MONGO_URL']
        self.assertIn(urlparse(uri).hostname,('mongo','localhost','127.0.0.1'))
        c=MongoClient(uri);db=c['test_asset_'+uuid.uuid4().hex]
        try:
            db.rigs.insert_one({'id':'stable-rig','number':'RIG-21','warehouse_id':'NSW'})
            db.equipment.create_index('code',unique=True)
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'source.xlsx';self.workbook(p);rows,_=read_asset(p,'QLD')
                manifest=backup_database(db,Path(d)/'backup')
                self.assertEqual(manifest['collections']['rigs']['count'],1)
                restored_name='test_asset_restore_'+uuid.uuid4().hex
                try:
                    restored=restore_backup(c,Path(d)/'backup',restored_name)
                    self.assertEqual(restored.rigs.find_one({})['id'],'stable-rig')
                    self.assertTrue(restored.equipment.index_information()['code_1']['unique'])
                finally:c.drop_database(restored_name)
                result=apply_import(db,plan_import(db,rows),'hash')
                self.assertEqual(result['added'],1)
                asset=db.equipment.find_one({})
                self.assertEqual(asset['rig_id'],'stable-rig');self.assertEqual(asset['warehouse_id'],'NSW')
                self.assertEqual(db.rigs.find_one({})['number'],'RIG-21')
                self.assertEqual(db.rigs.find_one({})['legion_id'],'LGN021')
                self.assertEqual(apply_import(db,plan_import(db,rows),'hash')['skipped'],1)
                self.assertEqual(db.equipment.count_documents({}),1)
                second={**rows[0], 'identifier':'R22', 'source_key':'compliance:R22', 'code':'LGN022', 'legion_id':'LGN022'}
                self.assertEqual(apply_import(db,plan_import(db,[second]),'hash')['added'],1)
                self.assertEqual(apply_import(db,plan_import(db,[rows[0],second]),'hash')['skipped'],2)
        finally:c.drop_database(db.name);c.close()

class QrOriginTest(unittest.TestCase):
    def test_only_allowed_frontend_replaces_old_origin(self):
        from unittest.mock import patch
        from starlette.requests import Request
        import server
        def request(origin):
            return Request({'type':'http','headers':[(b'origin',origin.encode())]})
        with patch.object(server,'CORS_ORIGINS',['https://siscompanion.vercel.app']):
            original='https://old.example/bin/stable?view=1'
            self.assertEqual(server.current_qr_payload(original,request('https://siscompanion.vercel.app')), 'https://siscompanion.vercel.app/bin/stable?view=1')
            self.assertEqual(server.current_qr_payload(original,request('https://unknown.example')),original)
            self.assertEqual(server.current_qr_payload('KIT-01',request('https://siscompanion.vercel.app')),'KIT-01')
