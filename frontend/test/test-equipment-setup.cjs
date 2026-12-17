const assert=require('node:assert/strict')
const ts=require('typescript'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const exportsValue={}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/feature/equipment/model/setup.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exportsValue})
const {kitDraft,validKit,kitPayload,equipmentProfile}=exportsValue
assert.equal(kitDraft({kit_contents:['Hose']})[0].quantity,'1')
assert(validKit([{name:'Hose',quantity:'3'}]))
assert(!validKit([{name:'Hose',quantity:'0'}]))
assert(!validKit([{name:'Hose',quantity:'1.5'}]))
assert(!validKit([{name:'Hose',quantity:'1'},{name:' hose ',quantity:'1'}]))
assert.equal(kitPayload([{name:' Hose ',quantity:'3'}])[0].quantity,3)
assert.equal(equipmentProfile({name:'Packer testing unit'}).registration,false)
assert.equal(equipmentProfile({name:'Packer testing unit'}).service,false)
assert.equal(equipmentProfile({name:'Truck',track_registration:false}).registration,false)
console.log('Kit quantities, legacy names, duplicate validation and optional equipment records passed.')

assert(!validKit([{name:'Hose',quantity:'3',missing_quantity:'1'}]))
assert(!validKit([{name:'Hose',quantity:'3',missing_quantity:'4',missing_note:'Lost'}]))
assert(!validKit([{name:'Hose',quantity:'3',missing_quantity:''}]))
assert(validKit([{name:'Hose',quantity:'3',missing_quantity:'1',missing_note:'Awaiting replacement'}]))
const missing=kitPayload([{name:'Hose',quantity:'3',missing_quantity:'1',missing_note:' Awaiting replacement '}])[0]
assert.equal(missing.missing_quantity,1)
assert.equal(kitDraft({kit_items:[missing]})[0].missing_note,'Awaiting replacement')

const measured = {name:'Hose',quantity:'7.5',quantity_mode:'measurement',measurement_unit:'m'}
assert(validKit([measured]))
assert.equal(kitPayload([measured])[0].quantity,7.5)
assert.equal(kitPayload([measured])[0].measurement_value,null)
assert.equal(kitDraft({kit_items:kitPayload([measured])})[0].quantity_mode,'measurement')
for (const value of ['', '0', '-2', 'Infinity', 'wrong']) assert(!validKit([{...measured,quantity:value}]))
assert(!validKit([{...measured,measurement_unit:undefined}]))
assert(!validKit([{name:'Clamp',quantity:'1.5',quantity_mode:'quantity'}]))
assert(validKit([{...measured,missing_quantity:'0.5',missing_note:'Short length'}]))
assert.equal(exportsValue.kitAmount({quantity_mode:'measurement',measurement_unit:'m'},7.5),'7.5 m')

const stockKit = { name: 'Hose', quantity: '3', stock_product_id: 'p1', stock_sku: 'HOSE-1' }
assert.equal(kitPayload([stockKit])[0].stock_product_id, 'p1')
assert.equal(kitDraft({ kit_items: kitPayload([stockKit]) })[0].stock_sku, 'HOSE-1')

const stockSetup = { ...stockKit, issue_from_stock: true, stock_bin_id: 'b', stock_bin_code: 'SEC1-L1-B01', stock_unit: 'ea' }
assert(validKit([stockSetup]))
assert(!validKit([{ ...stockSetup, stock_bin_id: undefined }]))
const savedStock = { ...kitPayload([stockSetup])[0], stock_issued_quantity: 3, stock_bin_id: 'b', stock_unit: 'ea' }
const reopenedStock = kitDraft({ kit_items: [savedStock] })[0]
assert.equal(reopenedStock.issue_from_stock, undefined)
assert.equal(reopenedStock.stock_issued_quantity, 3)
assert.equal(kitPayload([reopenedStock])[0].stock_issued_quantity, 3)

assert(!validKit([{ ...stockSetup, stock_available: 2 }]))
assert(validKit([{ ...stockSetup, stock_available: 2, missing_quantity: '1', missing_note: 'One missing' }]))
