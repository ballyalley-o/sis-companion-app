"""Verify reset scope without connecting to any database."""
import contextlib
import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch
from maintenance.reset_catalogue import CLEAR_COLLECTION, PRESERVE_COLLECTION, reset_in_transaction, main

class ResetTest(unittest.TestCase):
    def test_clear_scope_and_preserved_identity_collections(self):
        db = MagicMock()
        session = object()
        counts = {name: 1 for name in PRESERVE_COLLECTION}
        result = reset_in_transaction(db, session, 'at', counts)
        self.assertEqual(set(result), set(CLEAR_COLLECTION))
        for name in CLEAR_COLLECTION:
            db[name].delete_many.assert_any_call({}, session=session)
        self.assertTrue(set(PRESERVE_COLLECTION).isdisjoint(CLEAR_COLLECTION))
        self.assertEqual({call.args[0] for call in db.__getitem__.call_args_list}, set(CLEAR_COLLECTION))
        db.trips.update_many.assert_called_once()
        self.assertEqual(db.trips.update_many.call_args.args[1]['$set']['items'], [])
        self.assertTrue(db.system_settings.update_one.call_args.args[1]['$set']['disabled'])
        db.audit_logs.insert_one.assert_called_once()
    def test_dry_run_never_deletes_or_prints_credentials(self):
        with tempfile.TemporaryDirectory() as directory:
            env = Path(directory) / 'private.env'
            env.write_text('MONGO_URL=mongodb://user:never-print-this@cluster.example.test:27017/app\nDB_NAME=app\n')
            client = MagicMock()
            db = client.__getitem__.return_value
            db.__getitem__.return_value.count_documents.return_value = 1
            db.trips.count_documents.return_value = 1
            output = io.StringIO()
            with patch('maintenance.reset_catalogue.MongoClient', return_value=client), patch('sys.argv', ['reset', '--env-file', str(env)]), contextlib.redirect_stdout(output):
                main()
            db.__getitem__.return_value.delete_many.assert_not_called()
            db.system_settings.update_one.assert_not_called()
            self.assertNotIn('never-print-this', output.getvalue())
            self.assertIn('DRY RUN ONLY', output.getvalue())
    def test_local_target_refused_even_with_apply(self):
        with tempfile.TemporaryDirectory() as directory:
            env = Path(directory) / 'private.env'
            env.write_text('MONGO_URL=mongodb://localhost:27017/app\nDB_NAME=app\n')
            with patch('maintenance.reset_catalogue.MongoClient') as client, patch('sys.argv', ['reset', '--env-file', str(env), '--apply']):
                with self.assertRaises(SystemExit): main()
                client.assert_not_called()

if __name__ == '__main__': unittest.main()
