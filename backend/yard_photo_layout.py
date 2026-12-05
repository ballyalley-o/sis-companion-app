"""Apply the supplied QLD photo arrangement without changing bins or contents."""
from warehouse_layout import LayoutIn, WarehouseLayout, read_layout

# Left-to-right order and grouping from the supplied panorama. Not surveyed sizes.
PHOTO_POSITION = {
    'C01': (30, 180, 45, 140), 'C02': (80, 180, 45, 140),
    'C03': (170, 180, 45, 140), 'S1C04': (220, 180, 45, 140),
    'GTC05': (270, 180, 45, 140), 'S2C06': (320, 180, 45, 140),
    'GPC07': (370, 180, 45, 140), 'C08': (420, 180, 45, 140),
    'C09': (470, 180, 45, 140), 'C10': (620, 180, 105, 80),
    'TEMPC11': (800, 180, 45, 140), 'TEMPC12': (850, 180, 45, 140),
    'MC13': (940, 180, 90, 80), 'YARD': (30, 420, 1000, 180),
}

async def apply_photo_layout(db, user, audit, iso, nid):
    saved = await read_layout(db, 'QLD')
    sections = []
    for row in saved['sections']:
        position = PHOTO_POSITION.get(row['code'])
        sections.append({**row, **dict(zip(['x', 'y', 'width', 'height'], position))} if position and row.get('kind') in ['container', 'yard'] else row)
    body = LayoutIn(title=saved['title'], expected_revision=saved['revision'], sections=sections)
    return await WarehouseLayout(db, audit, iso, nid).apply('QLD', body, user)
