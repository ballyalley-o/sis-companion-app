"""Atomic availability checks shared by every stock consumer."""
def available_expression():
    return {"$subtract": [{"$ifNull": ["$qty", 0]}, {"$ifNull": ["$transfer_reserved", 0]}]}

def available_filter(quantity):
    return {"$expr": {"$gte": [available_expression(), quantity]}}

def available_quantity(row):
    return max(0, row.get("qty", 0) - row.get("transfer_reserved", 0))
