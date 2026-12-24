"""Ordinary Kit IDs use equipment names; existing Legion category rules stay intact."""
from fastapi import HTTPException
from domain.identity import unused_identity
from equipment_compliance import legion_code

async def generate_equipment_code(db, name, category='', identifier=''):
    try:
        legion = legion_code(category + ' ' + name, identifier)
    except ValueError as error:
        raise HTTPException(422, str(error))
    return {'code': legion or await unused_identity(db.equipment, 'code', name)}
