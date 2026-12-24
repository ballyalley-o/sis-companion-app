"""Evidence-only, repeatable planning for historical equipment activity."""
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json

from equipment_handover import native_event, tracker_row

ACTIONS = {
    'equipment.create': 'Registered',
    'equipment.create_allocation_import': 'Registered',
    'equipment.registry_update': 'Registry updated',
    'equipment.update': 'Registry updated',
    'equipment.photo': 'Photo updated',
    'equipment.reference_photos': 'Reference photos updated',
    'equipment.available': 'Availability updated',
}

def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str, separators=(',', ':')).encode()).hexdigest()

def moment(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        # Legacy date-only records use Brisbane's local date. Do not invent a time.
        if parsed.tzinfo is None:
            from zoneinfo import ZoneInfo
            parsed = parsed.replace(tzinfo=ZoneInfo('Australia/Brisbane'))
        return parsed.astimezone(timezone.utc)
    except (TypeError, ValueError):
        return None

def allocation_action(before, after):
    if (after or {}).get('kind') == 'unassigned':
        return 'Allocation cleared'
    return 'Allocated' if not before or before.get('kind') == 'unassigned' else 'Allocation transferred'

def plan_history(equipment, audits, loans, handovers):
    assets = {row['id']: row for row in equipment}
    existing = [*handovers, *(event for asset in equipment for event in asset.get('registry_events', []))]
    existing += [event for loan in loans for returned in (False, True) if (event := native_event(loan, returned))]
    seen = {(e.get('equipment_id'), e.get('action'), moment(e.get('event_time'))) for e in existing}
    seen_ids = {e['id'] for e in existing}
    events, gaps = [], []
    duplicates = 0
    represented_allocations = set()

    def add(asset, action, at, actor, identity, details=None, before=None, after=None, origin='audit'):
        nonlocal duplicates
        when = moment(at)
        if when is None:
            gaps.append({'equipment_id': asset['id'], 'source_id': identity, 'reason': 'Original date is missing or invalid'})
            return
        key = (asset['id'], action, when)
        if identity in seen_ids or key in seen:
            duplicates += 1
            return
        seen.add(key)
        seen_ids.add(identity)
        details = details or {}
        code = details.get('code') or asset['code']
        note = f"Historical {action.lower()}. Recorded by: {actor or 'Not recorded'}. "
        note += 'Recovered from saved ' + origin + ' history. '
        fields = [field for field in details.get('fields', []) if field not in ('updated_at', 'kit_updated_at')]
        if fields:
            note += 'Fields recorded: ' + ', '.join(fields) + '. Earlier values were not retained for all fields. '
        note += 'Equipment name and home base identify the current record; historical name/home base may not have been retained. No signature, condition check or physical movement is inferred.'
        events.append({
            'id': identity, 'equipment_id': asset['id'], 'equipment_code': code,
            'equipment_name': asset.get('name') or code, 'warehouse_id': asset['warehouse_id'],
            'action': action, 'event_time': at, 'at': at,
            'date_precision': 'date' if len(str(at)) == 10 else 'datetime',
            'recorded_by': actor or 'Not recorded', 'handed_over_by': '', 'received_by': '',
            'rig_number': '', 'destination': '', 'destination_raw': '', 'due_back': '',
            'condition': 'Not checked', 'accessory_check': 'Not checked', 'missing_items_damage': 'Not checked',
            'photo_reference': '', 'collector_signed': False, 'notes': note,
            'source': 'backfill', 'transaction_type': 'registry',
            'historical_identity_incomplete': True, 'before': before or {}, 'after': after or {},
            'provenance': {'kind': origin, 'source_id': identity, 'details': details},
        })

    # Embedded allocation history has the strongest before/after evidence. Audit
    # copies of that same version must not become a second transaction.
    for asset in equipment:
        for allocation in asset.get('allocation_history', []):
            key = (asset['id'], allocation.get('version')) if allocation.get('version') else (asset['id'], None, moment(allocation.get('at')))
            represented_allocations.add(key)
            identity = f"{asset['id']}:allocation:{allocation['version']}" if allocation.get('version') else 'backfill:allocation:' + fingerprint([asset['id'], allocation])
            add(asset, allocation_action(allocation.get('before'), allocation.get('after')),
                allocation.get('at'), allocation.get('by'), identity,
                details={k: allocation[k] for k in ('version', 'reason', 'source_sha256') if k in allocation},
                before=allocation.get('before'), after=allocation.get('after'), origin='allocation')

    registered = {e.get('equipment_id') for e in existing if e.get('action') == 'Registered'}
    for audit in sorted(audits, key=lambda row: str(row.get('at', ''))):
        if audit.get('action') == 'equipment.linked_csv_import':
            duplicates += 1
            continue
        asset = assets.get(audit.get('entity_id'))
        if not asset:
            gaps.append({'source_id': audit.get('id'), 'reason': 'Equipment no longer exists; original audit preserved'})
            continue
        action = audit.get('action')
        details = audit.get('details') or {}
        if action in ('equipment.checkout', 'equipment.return'):
            expected = ('Signed out', 'Sign out') if action.endswith('checkout') else ('Returned', 'Return')
            if not any(e.get('equipment_id') == asset['id'] and e.get('action') in expected and moment(e.get('event_time')) == moment(audit.get('at')) for e in existing):
                # Checkout audit timestamps can be milliseconds after the loan.
                if not any(loan.get('equipment_id') == asset['id'] and moment(loan.get('checkout_at' if action.endswith('checkout') else 'return_at')) and moment(audit.get('at')) and abs((moment(loan.get('checkout_at' if action.endswith('checkout') else 'return_at')) - moment(audit['at'])).total_seconds()) < 60 for loan in loans):
                    gaps.append({'source_id': audit.get('id'), 'reason': 'Physical transaction has no matching saved loan; not reconstructed'})
            continue
        if action in ('equipment.allocate', 'equipment.allocate_import'):
            key = (asset['id'], details.get('version')) if details.get('version') else (asset['id'], None, moment(audit.get('at')))
            if key in represented_allocations:
                duplicates += 1
                continue
            label = allocation_action(details.get('before'), details.get('after'))
            add(asset, label, audit.get('at'), audit.get('user_name'), 'backfill:audit:' + audit['id'], details, details.get('before'), details.get('after'))
            continue
        if action not in ACTIONS:
            gaps.append({'source_id': audit.get('id'), 'reason': 'Unsupported audit action: ' + str(action)})
            continue
        label = ACTIONS[action]
        if label == 'Registered':
            registered.add(asset['id'])
        add(asset, label, audit.get('at'), audit.get('user_name'),
            asset['id'] + ':registered' if label == 'Registered' else 'backfill:audit:' + audit['id'],
            details, before={'kit_items': details['kit_before']} if details.get('kit_before') else None,
            after={'kit_items': details['kit_after']} if details.get('kit_after') else None)
    for asset in equipment:
        if asset['id'] not in registered:
            add(asset, 'Registered', asset.get('created_at'), asset.get('created_by'),
                asset['id'] + ':registered', origin='equipment registration timestamp')
    events.sort(key=lambda event: (moment(event['event_time']), event['id']))
    return {'events': events, 'gaps': gaps, 'duplicates_skipped': duplicates,
            'by_action': dict(Counter(event['action'] for event in events))}

def current_tracker(asset, loans, events, at):
    """Keep actual custody/inspection data; historical activity is not a new handover."""
    related = [loan for loan in loans if loan.get('equipment_id') == asset['id']]
    related.sort(key=lambda loan: (moment(loan.get('checkout_at')) or datetime.min.replace(tzinfo=timezone.utc), loan['id']), reverse=True)
    current = next((loan for loan in related if loan['id'] == asset.get('current_loan_id') and loan.get('status') == 'out'), None)
    row = tracker_row(asset, current or (related[0] if related else None), at)
    latest = max(events, key=lambda event: moment(event.get('event_time')) or datetime.min.replace(tzinfo=timezone.utc), default=None)
    known_times = [moment(row.get('last_confirmed_at')), moment(row.get('last_transaction_at'))]
    known_times += [moment(loan.get('return_at') or loan.get('checkout_at')) for loan in related]
    known = max((value for value in known_times if value), default=None)
    if latest and (known is None or moment(latest['event_time']) >= known):
        row.update(latest_record_number=latest['record_number'], latest_handover_id=latest['id'])
    if latest:
        row['last_transaction_at'] = latest['event_time']
    return row
