from domain.asset_code import generate

async def generate_equipment_code(db, name, category='', identifier='', stem='', legion=''):
    return {'code': await generate(db,name,stem=stem,category=category,identifier=identifier,legion=legion)}
