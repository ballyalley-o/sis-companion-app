"""Name-based SKU suggestions include the current parent and variant values."""
from domain.identity import unused_identity

async def generate_sku(db, name, variant=''):
    return {'sku': await unused_identity(db.products, 'sku', name, variant)}
