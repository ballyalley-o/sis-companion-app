import json
from pathlib import Path
import tempfile
import unittest
from run import backup, configuration, child_environment, create_manifest, TAG
from verify import verify


def settings(**changes):
    env = dict(BACKUP_MONGO_URL='mongodb://backup:secret@mongo:27017/app', BACKUP_DB_NAME='app',
               BACKUP_SOURCE_BUCKET='live-photo', BACKUP_SOURCE_ENDPOINT='https://live.example.com',
               BACKUP_SOURCE_ACCESS_KEY_ID='source-read-only', BACKUP_SOURCE_SECRET_ACCESS_KEY='source-secret',
               BACKUP_BUCKET='private-backup', BACKUP_ENDPOINT='https://backup.example.com',
               BACKUP_ACCESS_KEY_ID='destination', BACKUP_SECRET_ACCESS_KEY='destination-secret',
               RESTIC_PASSWORD='test-only-strong-password-over-24-characters')
    env.update(changes)
    return env

class BackupSafety(unittest.TestCase):
    def test_missing_unsafe_and_shared_destination_rejected(self):
        for changes in ({'BACKUP_BUCKET':''}, {'RESTIC_PASSWORD':'short'}, {'BACKUP_ENDPOINT':'http://backup.example.com'},
                        {'BACKUP_DB_NAME':'bad/name'}, {'BACKUP_ENDPOINT':'https://live.example.com','BACKUP_BUCKET':'live-photo'}):
            with self.assertRaises(ValueError): configuration(settings(**changes))
    def test_separate_storage_credentials(self):
        env=child_environment(configuration(settings()))
        self.assertEqual(env['AWS_ACCESS_KEY_ID'],'destination')
        self.assertEqual(env['RCLONE_CONFIG_LIVE_ACCESS_KEY_ID'],'source-read-only')
        self.assertIn('/private-backup/'+TAG,env['RESTIC_REPOSITORY'])
    def execute(self, fail=None):
        with tempfile.TemporaryDirectory() as private:
            root=Path(private)/'snapshot'
            calls=[]
            def runner(args,env):
                calls.append(args)
                if args[0]=='mongodump':
                    config=Path(next(item.split('=',1)[1] for item in args if item.startswith('--config=')))
                    self.assertEqual(config.stat().st_mode & 0o777,0o600)
                    self.assertNotIn('mongodb://',' '.join(args))
                    (root/'database.archive.gz').write_bytes(b'fake nonempty database dump')
                if args[:2]==['rclone','copy']:(root/'photos'/'kit.jpg').write_bytes(b'photo')
                if fail and args[:len(fail)]==fail:raise RuntimeError('Injected failure')
            try: result=backup(configuration(settings()),{},root,runner)
            except RuntimeError:result=None
            return calls,result
    def test_success_checks_before_retention_and_never_writes_source(self):
        calls,result=self.execute()
        self.assertTrue(result['ok'])
        forget=next(row for row in calls if row[:2]==['restic','forget'])
        self.assertIn('15d',forget)
        self.assertIn('--keep-last',forget)
        self.assertLess(calls.index(['restic','check','--read-data']),calls.index(forget))
        self.assertFalse(any(row[:2] in [['rclone','sync'],['rclone','delete'],['rclone','purge']] for row in calls))
    def test_failed_dump_copy_or_verification_never_prunes(self):
        for stage in [['mongodump'],['rclone','copy'],['rclone','check'],['restic','backup'],['restic','check','--read-data']]:
            with self.subTest(stage=stage):
                calls,result=self.execute(stage)
                self.assertIsNone(result)
                self.assertFalse(any(row[:2]==['restic','forget'] for row in calls))
    def test_restore_checks_content_inventory_and_traversal(self):
        with tempfile.TemporaryDirectory() as private:
            root=Path(private)
            (root/'photos').mkdir()
            (root/'database.archive.gz').write_bytes(b'database')
            (root/'photos'/'kit.jpg').write_bytes(b'photo')
            manifest=create_manifest(root,configuration(settings()),'test')
            self.assertEqual(verify(root),2)
            (root/'photos'/'kit.jpg').write_bytes(b'changed')
            with self.assertRaises(ValueError):verify(root)
            manifest['files'][0]['path']='../escape'
            (root/'manifest.json').write_text(json.dumps(manifest))
            with self.assertRaises(ValueError):verify(root)
