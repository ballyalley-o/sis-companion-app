"""Internal inventory is the safe default; Zoho must be explicitly enabled."""
import os

PROVIDER = os.environ.get("INVENTORY_PROVIDER", "internal").strip().lower()
if PROVIDER not in ("internal", "zoho"):
    raise RuntimeError("INVENTORY_PROVIDER must be internal or zoho")
INTERNAL = PROVIDER == "internal"
