"""Independent sequential suggestions for general, Sonic and Geotech tool codes."""
import re

PREFIX = {'general': 'PK-GEN-', 'sonic': 'PK-SNC-', 'geotech': 'PK-GEO-'}

def tool_family(tool):
    if tool.get('code_family') in PREFIX:
        return tool['code_family']
    code, category = tool.get('code', '').upper(), tool.get('category', '').lower()
    if code.startswith(('PK-SNC-', 'SNC-', 'SONIC-')) or 'sonic' in category:
        return 'sonic'
    if code.startswith(('PK-GEO-', 'GEO-', 'GEOTECH-')) or 'geotech' in category or category == 'geo':
        return 'geotech'
    return 'general'

async def generate_tool_code(db, family):
    tools = await db.tools.find({}, {'code': 1, 'code_family': 1, 'category': 1, 'created_at': 1}).to_list(None)
    if family == 'general':
        numbers = [int(m[1]) for tool in tools for key in ('code', '_id')
                   if (m := re.fullmatch(r'(?:PK-GEN|TL)-(\d+)', str(tool.get(key, '')), re.I))]
        return {'code': f"PK-GEN-{max(numbers, default=0) + 1:03d}", 'family': family}
    members = [tool for tool in tools if tool_family(tool) == family]
    members.sort(key=lambda tool: (str(tool.get('created_at', '')), tool.get('code', '')), reverse=True)
    last = next((re.fullmatch(r'(.*?)(\d+)', tool['code']) for tool in members if re.fullmatch(r'(.*?)(\d+)', tool.get('code', ''))), None)
    prefix, width = (last[1], len(last[2])) if last else (PREFIX[family], 3)
    used = {str(tool.get('code', '')).upper() for tool in tools} | {str(tool.get('_id', '')).upper() for tool in tools}
    pattern = re.compile(re.escape(prefix) + r'(\d+)$', re.I)
    maximum = max((int(match[1]) for value in used if (match := pattern.fullmatch(value))), default=0)
    code = prefix + str(maximum + 1).zfill(width)
    return {'code': code, 'family': family}
