"""Canonical location identities and configured bay numbering."""

import re

BIN_PATTERN = re.compile(r"^SEC([1-9]\d*)-L([1-9]\d*)-B(0*[1-9]\d*)$", re.I)


def canonical_bin(code):
    match = BIN_PATTERN.fullmatch(code.strip())
    if not match:
        raise ValueError("Use SEC{number}-L{number}-B{number}, for example SEC1-L1-B01")
    section, level, bay = map(int, match.groups())
    if max(section, level, bay) > 9999:
        raise ValueError("Section, level and bay numbers must be below 10000")
    return f"SEC{section}-L{level}-B{bay:02}"


def canonical_location(code):
    code = code.strip().upper()
    if re.match(r"^SEC[0-9]", code):
        return canonical_bin(code)
    if not re.fullmatch(r"[A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)*", code) or len(code) > 80:
        raise ValueError("Use a rack code, container ID or yard position without spaces")
    match = re.fullmatch(r"(.+)-L([0-9]+)-B([0-9]+)", code)
    if match:
        prefix, level, bay = match.groups()
        if not 1 <= int(level) <= 9999 or not 1 <= int(bay) <= 9999:
            raise ValueError("Level and bay numbers must be 1–9999")
        return f"{prefix}-L{int(level)}-B{int(bay):02}"
    match = re.fullmatch(r"(.+)-P([0-9]+)", code)
    if match:
        prefix, position = match.groups()
        if not 1 <= int(position) <= 9999:
            raise ValueError("Position numbers must be 1–9999")
        return f"{prefix}-P{int(position):02}"
    return code


def position_code(section, level, bay):
    kind = section.get("kind", "rack")
    if kind != "rack" and section["bays_per_level"] == [1]:
        return section["code"]
    if kind == "yard":
        return f"{section['code']}-P{bay:02}"
    return f"{section['code']}-L{level}-B{bay:02}"


def bay_numbers(section, level):
    first = (section.get("first_bay_per_level") or [1] * len(section["bays_per_level"]))[level - 1]
    return range(first, first + section["bays_per_level"][level - 1])


def layout_codes(sections):
    return {
        position_code(section, level, bay): section
        for section in sections
        for level in range(1, len(section["bays_per_level"]) + 1)
        for bay in bay_numbers(section, level)
    }
