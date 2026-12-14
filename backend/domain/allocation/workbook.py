"""Read the revised vehicle assignments without changing the source workbook."""
import re
from openpyxl import load_workbook

def vehicle_allocations(path):
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        sheet = book['ASSETS']
        headers = list(sheet.values)[:4]
        if str(headers[2][4]).strip().upper() != 'REVISED':
            raise ValueError('Expected REVISED allocation in column E of ASSETS')
        rows, seen = [], set()
        for row_number, row in enumerate(sheet.values, 1):
            identifier = str(row[0] or '').strip().upper()
            if not re.fullmatch(r'V\d+', identifier):
                continue
            if identifier in seen:
                raise ValueError(f'Duplicate vehicle identifier: {identifier}')
            seen.add(identifier)
            group = str(row[4] or '').strip()
            rows.append({'identifier': identifier, 'registration': str(row[2] or '').strip(), 'name': str(row[1] or '').strip(), 'group': group, 'sheet': 'ASSETS', 'row': row_number})
        return rows
    finally:
        book.close()

def rig_match(group, rigs):
    match = re.fullmatch(r'R0*(\d+) Group', group, re.I)
    if not match:
        return None
    number = int(match[1])
    matches = [rig for rig in rigs if any(re.fullmatch(r'(?:RIG[- ]*|R|LGN0)0*' + str(number), str(rig.get(key, '')), re.I) for key in ('number', 'legion_id'))]
    if len(matches) != 1:
        raise ValueError(f'{group}: expected one rig match, found {len(matches)}')
    return matches[0]

def allocation_plan(rows, assets, rigs):
    from .schema import GROUPS
    result = []
    for row in rows:
        # Identifier/code is authoritative; never guess from similar vehicle names.
        identifier = row['identifier']
        code = f'LGN1{int(identifier[1:]):02d}'
        matches = [asset for asset in assets if str(asset.get('identifier', '')).strip().upper() == identifier or asset.get('code') in (identifier, code)]
        entry = {**row, 'status': 'ready'}
        if len(matches) != 1:
            entry.update(status='missing' if not matches else 'conflict', error=f'{len(matches)} matching equipment records')
        else:
            asset = matches[0]
            entry.update(equipment_id=asset['id'], code=asset['code'], expected_version=asset.get('allocation_version', 0), previous=asset.get('allocation'))
            try:
                rig = rig_match(row['group'], rigs)
                if rig:
                    entry.update(kind='rig', rig_id=rig['id'], label=rig.get('legion_id') or rig['number'], state=rig.get('warehouse_id'))
                elif row['group'] in GROUPS:
                    entry.update(kind='state' if row['group'] in ('QLD', 'NSW') else 'group', label=row['group'])
                else:
                    raise ValueError('No revised allocation or unknown group')
            except ValueError as error:
                entry.update(status='conflict', error=str(error))
        result.append(entry)
    return result
