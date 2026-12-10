"""Optional human-friendly search terms without changing canonical IDs."""
from typing import Annotated
from pydantic import AfterValidator, Field

def clean_terms(values):
    result, seen = [], set()
    for value in values:
        value = value.strip()
        if not value or len(value) > 80:
            raise ValueError('Use nonempty search terms of at most 80 characters')
        if value.casefold() not in seen:
            result.append(value)
            seen.add(value.casefold())
    return result

SearchTerms = Annotated[list[str], Field(max_length=20), AfterValidator(clean_terms)]
