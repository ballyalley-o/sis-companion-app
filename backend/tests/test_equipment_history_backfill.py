"""Backfill never invents custody and is repeatable without rewriting history."""
import copy
import unittest
from unittest.mock import MagicMock, patch
from equipment_history_backfill import plan_history, current_tracker

AT = '2026-12-20T01:00:00+00:00'

class HistoryBackfillTest(unittest.TestCase):
    def setUp(self):
        self.asset = {'id': 'kit', 'code': 'KIT1', 'name': 'Kit', 'warehouse_id': 'QLD',
                      'created_at': '2026-12-01T01:00:00+00:00', 'created_by': 'Admin',
                      'status': 'available', 'registry_status': 'Available', 'current_loan_id': None}

    def plan(self, audits=None, loans=None, handovers=None):
        return plan_history([self.asset], audits or [], loans or [], handovers or [])

    def test_creation_and_edits_are_evidence_only_and_repeatable(self):
        audit = {'id': 'edit', 'entity_id': 'kit', 'action': 'equipment.registry_update', 'at': AT,
                 'user_name': 'Jane', 'details': {'fields': ['name', 'serial_number']}}
        original = copy.deepcopy(self.asset)
        result = self.plan([audit])
        self.assertEqual(len(result['events']), 2)
        edit = next(e for e in result['events'] if e['action'] == 'Registry updated')
        self.assertEqual(edit['recorded_by'], 'Jane')
        self.assertEqual(edit['event_time'], AT)
        self.assertEqual(edit['before'], {})
        self.assertEqual(edit['destination'], '')
        self.assertFalse(edit['collector_signed'])
        self.assertIn('Earlier values were not retained', edit['notes'])
        self.assertEqual(self.plan([audit], handovers=result['events'])['events'], [])
        self.assertEqual(self.asset, original)

    def test_mirrored_allocation_audit_is_not_duplicated(self):
        after = {'kind': 'rig', 'label': 'R11', 'tenure': 'permanent'}
        allocation = {'version': 1, 'at': AT, 'by': 'Admin', 'before': None, 'after': after}
        self.asset['allocation_history'] = [allocation]
        audit = {'id': 'a', 'entity_id': 'kit', 'action': 'equipment.allocate', 'at': '2026-12-20T01:00:00.005+00:00', 'details': allocation}
        result = self.plan([audit])
        allocations = [e for e in result['events'] if e['action'] == 'Allocated']
        self.assertEqual(len(allocations), 1)
        self.assertEqual(allocations[0]['after'], after)
        self.assertEqual(allocations[0]['received_by'], '')
        self.assertEqual(self.plan([audit], handovers=result['events'])['events'], [])

    def test_existing_native_checkout_and_return_are_preserved(self):
        loan = {'id': 'loan', 'equipment_id': 'kit', 'warehouse_id': 'QLD', 'status': 'returned',
                'checkout_at': AT, 'return_at': '2026-12-21T01:00:00+00:00'}
        audits = [{'id': 'sign', 'entity_id': 'kit', 'action': 'equipment.checkout', 'at': AT},
                  {'id': 'return', 'entity_id': 'kit', 'action': 'equipment.return', 'at': loan['return_at']}]
        result = self.plan(audits, [loan])
        self.assertEqual([e['action'] for e in result['events']], ['Registered'])
        self.assertEqual(result['gaps'], [])

    def test_no_timestamp_or_missing_equipment_is_reported_not_invented(self):
        self.asset.pop('created_at')
        audit = {'id': 'orphan', 'entity_id': 'deleted', 'action': 'equipment.create', 'at': AT}
        result = self.plan([audit])
        self.assertEqual(result['events'], [])
        self.assertEqual(len(result['gaps']), 2)

    def test_new_embedded_activity_is_not_backfilled_again(self):
        self.asset['registry_events'] = [{'id': 'new', 'equipment_id': 'kit', 'action': 'Registry updated', 'event_time': AT}]
        audit = {'id': 'audit', 'entity_id': 'kit', 'action': 'equipment.registry_update', 'at': AT}
        result = self.plan([audit])
        self.assertEqual([e['action'] for e in result['events']], ['Registered'])

    def test_current_borrower_and_inspection_time_survive_older_backfill(self):
        self.asset.update(status='checked_out', current_loan_id='loan')
        loan = {'id': 'loan', 'equipment_id': 'kit', 'status': 'out', 'driller_name': 'Alex',
                'rig_number': '11', 'checkout_at': AT, 'due_at': '2026-12-30', 'checkout_record_number': '0020',
                'checkout_condition': 'Good'}
        historical = {'id': 'history', 'record_number': '0900', 'event_time': self.asset['created_at']}
        row = current_tracker(self.asset, [loan], [historical], '2026-12-24T01:00:00+00:00')
        self.assertEqual(row['current_holder'], 'Alex')
        self.assertEqual(row['tracker_status'], 'Signed out')
        self.assertEqual(row['latest_handover_id'], 'loan:Sign out')
        self.assertEqual(row['last_confirmed_at'], AT)
        self.assertEqual(row['condition'], 'Good')

    def test_allocation_event_does_not_become_a_physical_confirmation(self):
        self.asset['allocation'] = {'kind': 'rig', 'label': 'R11', 'tenure': 'permanent'}
        event = {'id': 'allocated', 'record_number': '0021', 'event_time': AT}
        row = current_tracker(self.asset, [], [event], '2026-12-24T01:00:00+00:00')
        self.assertEqual(row['tracker_status'], 'Allocated')
        self.assertEqual(row['current_holder'], '')
        self.assertEqual(row['last_confirmed_at'], '')
        self.assertEqual(row['latest_handover_id'], 'allocated')


class MaintenanceGuardTest(unittest.TestCase):
    def test_changed_source_aborts_before_any_transaction_write(self):
        from maintenance.backfill_equipment import apply_history
        db = MagicMock()
        session = db.client.start_session.return_value.__enter__.return_value
        session.with_transaction.side_effect = lambda callback: callback(session)
        source = {'equipment': [], 'audits': [], 'loans': [], 'handovers': []}
        with patch('maintenance.backfill_equipment.read_source', return_value={**source, 'equipment': [{'id': 'new'}]}):
            with self.assertRaisesRegex(RuntimeError, 'changed after preview'):
                apply_history(db, source, {'events': [], 'by_action': {}}, AT)
        db.equipment_handovers.insert_many.assert_not_called()
        db.equipment.bulk_write.assert_not_called()
        db.counters.update_one.assert_not_called()

    def test_number_range_avoids_existing_loan_numbers_and_reuses_reservations(self):
        from maintenance.backfill_equipment import reserve_numbers
        db = MagicMock()
        session = object()
        db.equipment_record_numbers.find.return_value = [{'_id': '0070', 'event_id': 'reused', 'equipment_id': 'kit'}]
        db.equipment_handovers.distinct.return_value = ['0028']
        db.equipment_loans.distinct.side_effect = [['0900'], []]
        db.counters.find_one_and_update.return_value = {'seq': 902}
        events = [{'id': key, 'equipment_id': 'kit'} for key in ('reused', 'first', 'second')]
        reserve_numbers(db, events, session)
        self.assertEqual([e['record_number'] for e in events], ['0070', '0901', '0902'])
        db.counters.update_one.assert_called_once_with({'_id': 'equipment_handover'}, {'$max': {'seq': 900}}, upsert=True, session=session)
        self.assertEqual(len(db.equipment_record_numbers.insert_many.call_args.args[0]), 2)
