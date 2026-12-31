"""Compact stock suggestions. Existing supplier codes are never rewritten."""
import re
from domain.identity import name_identity
from fastapi import HTTPException

FAMILY = {
    'SAFETY-GLASSES': 'SGL', 'CUT-E-RESISTANT-GLOVES': 'GLV-E',
    'BARRICADE-TAPE': 'TAP', 'EAR-PLUG': 'EPL', 'OVERALL': 'OVL',
    'HIVIS-SAFETY-VEST-ORANGE': 'VST-O', 'HIVIS-SAFETY-VEST-YELLOW': 'VST-Y',
    'CORE-TRAY-LID': 'TRY', 'PVC-SPLITS': 'SPL', 'PORTABLE-GAZEBO': 'GAZ',
    'FIRE-EXTINGUISHER': 'EXT', 'FIRE-EXTINGUISHER-COVER-BAG': 'EXB',
    'GUMBOOTS': 'GBT', 'PEN': 'PEN', 'PVC-SCREEN': 'SCR'
}
OPTION = {'CLEAR':'CLR','TINTED':'TNT','CAUTION':'CAU','DANGER':'DNG',
          'BLACK':'BLK','BLUE':'BLU','SINGLE':'EA','9-L':'L','10-XL':'XL','11-2XL':'2XL'}

def compact(name, variant=''):
    if not variant and ' — ' in name:
        name,variant = name.rsplit(' — ',1)
    parent = name_identity(name)
    screen = re.fullmatch(r'([0-9]+)MM-PVC-(?:THREADED-)?SCREEN',parent)
    stem = 'SCR'+screen[1] if screen else FAMILY.get(parent,parent)
    option = name_identity(re.sub(r'(?<=\d)\.(?=\d)','P',variant)) if variant.strip() else ''
    option = OPTION.get(option,option).replace('-','')[:6]
    if stem.startswith('M'):
        stem = 'S-'+stem
    limit = 9-len(option) if option else 10
    if len(stem)>limit and '-' in stem:
        stem = ''.join(word[:3] for word in stem.split('-'))
    return stem[:limit].rstrip('-') + ('-'+option if option else '')

async def generate_sku(db, name, variant='', session=None):
    base = compact(name,variant)
    used = set()
    for field in ('sku','previous_skus','original_sku'):
        values = await db.products.distinct(field, **({'session':session} if session else {}))
        used.update(str(v).upper() for v in values)
    if base not in used:
        return {'sku':base}
    for n in range(2,len(used)+3):
        suffix = '-'+str(n)
        candidate = base[:10-len(suffix)].rstrip('-')+suffix
        if candidate not in used:
            return {'sku':candidate}
    raise HTTPException(409,'Choose another SKU')
