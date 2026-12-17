const assert = require('node:assert/strict')
const fs = require('node:fs'), ts = require('typescript'), vm = require('node:vm')
const load = file => { const out = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: out }); return out }
const { supplierPayload } = load('src/feature/order/model/supplier-item.ts')
const base = { name: ' Gatics ', supplier: ' Supplier ', qty: '', note: '1 pallet, shipped from supplier' }
assert.equal(supplierPayload([base])[0].qty, null)
assert.equal(supplierPayload([{ ...base, qty: '2.5' }])[0].qty, 2.5)
assert.equal(supplierPayload([base])[0].name, 'Gatics')
for (const qty of ['0', '-2', 'NaN', 'Infinity', '1000001']) assert.throws(() => supplierPayload([{ ...base, qty }]))
assert.throws(() => supplierPayload([{ ...base, name: ' ' }]))
const { calendarPosition } = load('src/feature/date/model/position.ts')
for (const anchor of [{ x: 1300, y: 700, width: 200, height: 48 }, { x: 30, y: 20, width: 200, height: 48 }]) {
 const result = calendarPosition(anchor, 1440, 900)
 assert(result.left >= 12 && result.left + result.width <= 1428)
 assert(result.top >= 12 && result.top + result.maxHeight <= 888)
}
console.log('Supplier item validation and calendar placement passed')
