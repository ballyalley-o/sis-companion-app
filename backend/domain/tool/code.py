"""Sequence membership follows the code, never a category or stale family tag."""
import re

PREFIX = {'general': 'PK-GEN-', 'sonic': 'PK-SNC-', 'geotech': 'PK-GEO-'}


def code_family(code):
    return next((family for family, prefix in PREFIX.items()
                 if code.upper().startswith(prefix)), None)


async def generate_tool_code(db, family):
    prefix = PREFIX[family]
    # Legacy TL numbers share the General sequence. Original IDs remain reserved
    # even when a tool is renamed or archived.
    pattern = re.compile(r'(?:PK-GEN-|TL-)([0-9]+)' if family == 'general'
                         else re.escape(prefix) + r'([0-9]+)', re.I)
    tools = await db.tools.find({}, {'code': 1, '_id': 1}).to_list(None)
    numbers = (int(match[1]) for tool in tools for key in ('code', '_id')
               if (match := pattern.fullmatch(str(tool.get(key, '')))))
    return {'code': f'{prefix}{max(numbers, default=0) + 1:03d}', 'family': family}
