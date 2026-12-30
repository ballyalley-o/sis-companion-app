const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const moduleValue = { exports: {} }
const source = fs.readFileSync('src/feature/product/model/stock-list.ts', 'utf8')
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: moduleValue.exports, module: moduleValue })
const { selectStock, stockLocation, stockQuantity, initialStockFilter } = moduleValue.exports
const products = [
 {id:'1',name:'Zinc',sku:'A',reorder_level:3,totals:{QLD:0,NSW:8},locations:[{warehouse_id:'NSW',bin_code:'YARD',qty:8}]},
 {id:'2',name:'Adapter',sku:'Z',reorder_level:3,totals:{QLD:2},locations:[{warehouse_id:'QLD',bin_code:'SEC4-L2-B06',qty:2}]},
 {id:'3',name:'Cable',sku:'B',reorder_level:3,totals:{QLD:9},locations:[{warehouse_id:'QLD',bin_code:'C01',qty:9}]}
]
const ids = filter => Array.from(selectStock(products,'QLD',{...initialStockFilter,...filter}), p=>p.id)
assert.deepEqual(ids({}),['2','3','1'])
assert.deepEqual(ids({availability:'low'}),['2'])
assert.deepEqual(ids({availability:'empty'}),['1'])
assert.deepEqual(ids({availability:'available'}),['2','3'])
assert.deepEqual(ids({location:' sec4-l2 '}),['2'])
assert.deepEqual(ids({location:'yard'}),[])
assert.deepEqual(ids({sort:'quantity'}),['1','2','3'])
assert.deepEqual(ids({sort:'sku'}),['1','3','2'])
assert.equal(stockLocation(products[0],'QLD'),'No bin assigned')
assert.equal(products[0].id,'1','Sorting must not mutate API data')


assert.equal(stockQuantity(products[0], ""), 8)
assert.equal(selectStock(products, "", initialStockFilter).length, 3)
assert.equal(selectStock(products, "", {...initialStockFilter, location:"yard"})[0].id, "1")
assert.equal(stockLocation(products[0], ""), "NSW · YARD (8)")

for (const sort of ['name', 'sku', 'quantity']) {
 const ascending = ids({sort, direction:'asc'})
 assert.deepEqual(ids({sort, direction:'desc'}), [...ascending].reverse())
}
assert.deepEqual(ids({availability:'available', sort:'quantity', direction:'desc'}), ['3','2'])
console.log('Unfiltered all-warehouse defaults, totals, location scope and stock filters passed.')

assert.equal(moduleValue.exports.stockEditWarehouse(products[0]),'NSW')
assert.equal(moduleValue.exports.stockEditWarehouse(products[0],'QLD'),'QLD')

const marked = { locations: [{ bin_code: "SEC1-L1-B02", warehouse_id: "QLD", qty: 7, used_qty: 3 }] }
assert.equal(stockLocation(marked,"QLD"),"SEC1-L1-B02 (7 · 3 used)")
marked.locations[0].used_review = true
assert.match(stockLocation(marked,"QLD"), /recheck used count/)
