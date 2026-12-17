const assert = require('node:assert/strict')
const { source } = require('./support/source.cjs')
const { stockTakePayload, stockLinkedContents } = source('src/feature/equipment/model/stock-take.ts')
const check = [{ name: 'Hose', counted_quantity: 3, expected_quantity: 3, reviewed: true, status: 'present' }]
const selected = { name: 'Hose', product_id: 'p', bin_id: 'b', bin_code: 'SEC4-L2-B06', quantity: '2', unit: 'ea' }
assert.equal(stockTakePayload([], check).length, 0, 'Nothing selected means no stock deduction')
assert.equal(stockTakePayload([selected], check)[0].quantity, 2, 'Only actual selected quantity is sent')
assert.equal(stockTakePayload([selected], check)[0].bin_id, 'b')
for (const quantity of ['', '0', '-1', '4', '2.5', 'Infinity']) assert.throws(() => stockTakePayload([{ ...selected, quantity }], check))
assert.throws(() => stockTakePayload([{ ...selected, bin_id: '' }], check))
assert.equal(stockTakePayload([{ ...selected, quantity: '2.5' }], [{ ...check[0], quantity_mode: 'measurement', measurement_unit: 'm' }])[0].quantity, 2.5)
assert.equal(stockLinkedContents([{ name: 'Manual tool', quantity: 1 }, { name: 'Hose', quantity: 3, stock_product_id: 'p' }]).length, 1)
assert.equal(stockLinkedContents().length, 0)
console.log('Optional selected stock takes retain source bins and actual quantities; empty selections and already packed contents do not deduct stock.')
