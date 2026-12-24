"""Readable identity suggestions; catalogue writes remain the uniqueness authority."""
import re
import unicodedata
from fastapi import HTTPException


def name_identity(name, variant=''):
    def slug(value):
        text = unicodedata.normalize('NFKD', str(value)).encode('ascii', 'ignore').decode().upper()
        return re.sub(r'[^A-Z0-9]+', '-', text).strip('-')
    parent, option = slug(name), slug(variant)[:40].rstrip('-')
    if not parent:
        raise HTTPException(422, 'Enter a name before generating a code')
    if option:
        return parent[:79 - len(option)].rstrip('-') + '-' + option
    return parent[:80].rstrip('-')


async def unused_identity(collection, field, name, variant=''):
    base = name_identity(name, variant)
    used = {str(value).upper() for value in await collection.distinct(field, {field: {'$regex': '^' + re.escape(base[:72]), '$options': 'i'}})}
    if base not in used:
        return base
    for number in range(2, len(used) + 3):
        suffix = f'-{number}'
        code = base[:80 - len(suffix)].rstrip('-') + suffix
        if code not in used:
            return code
    raise HTTPException(503, 'Could not suggest an unused code; try again')
