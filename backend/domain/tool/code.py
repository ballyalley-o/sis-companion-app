from domain.asset_code import PREFIX, generate

def code_family(code):
    return next((family for family, prefix in PREFIX.items() if code.upper().startswith(prefix)), None)

async def generate_tool_code(db, family, stem='', name=''):
    return {'code': await generate(db,name,family,stem), 'family': family}
