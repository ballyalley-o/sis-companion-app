"""Known rig identifiers, retaining history without renaming stored activity."""
import re

def rig_numbers(rig, equipment):
    values = [rig.get("number"), rig.get("legion_id"), equipment.get("identifier"), equipment.get("legion_id")]
    values += rig.get("previous_numbers") or []
    values += [item.get("number") if isinstance(item, dict) else item for item in rig.get("number_history") or []]
    result = list(dict.fromkeys(str(value).strip() for value in values if value and str(value).strip()))
    # Legacy app, source register and Legion forms of the same assigned rig.
    for value in result[:]:
        match = re.fullmatch(r"(?:LGN0|RIG[- ]*|R)0*(\d{1,2})", value, re.I)
        if match:
            n = int(match[1])
            result.extend([f"RIG-{n:02d}", f"R{n:02d}", f"LGN0{n:02d}", f"Rig {n}"])
    return list(dict.fromkeys(result))
