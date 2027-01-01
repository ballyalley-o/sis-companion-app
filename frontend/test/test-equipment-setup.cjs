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

const legacySize = {name:'Hose',quantity:2,measurement_value:1.5,measurement_unit:'m'}
const legacyDraft = kitDraft({kit_items:[legacySize]})
assert.equal(kitPayload(legacyDraft)[0].measurement_value,1.5)
assert.equal(kitPayload(legacyDraft)[0].measurement_unit,'m')
for (const key of ['equipment_id','tool_id']) {
  const item = {name:'A01 · Pump', quantity:'1', [key]:'id1'}
  const payload = kitPayload([item])
  assert.equal(payload[0].stock_product_id, undefined)
  assert.equal(kitDraft({kit_items:payload})[0][key], 'id1')
}

for (const register_state of ["present", "unchecked"]) {
  const saved = kitPayload([{name:"Ground stakes", quantity:"1", register_state}])
  assert.equal(kitDraft({kit_items:saved})[0].register_state, register_state)
  assert.equal(saved[0].missing_quantity, undefined)
}

const { accessory } = require('./support/source.cjs').source('src/feature/equipment/model/accessory.ts')
const accessoryInfo = (name, link = {}) => accessory({ name, state: 'unchecked', quantity: 1 }, [{ name, ...link }])
assert.equal(accessoryInfo('Polyester wheeled bag').icon, 'bag-carry-on')
assert.equal(accessoryInfo('Standard bag').icon, 'bag-personal-outline')
assert.equal(accessoryInfo('Gazebo groundstakes kit').icon, 'nail')
const hammer = accessoryInfo('PK-GEN-012 · Rubber hammer', {tool_id:'internal'})
assert.equal(hammer.icon, 'hammer')
assert.equal(hammer.name, 'Rubber hammer')
assert.equal(hammer.detail, 'PK-GEN-012 · Unchecked · × 1')
assert.equal(accessoryInfo('Cable', {stock_sku:'M007'}).detail, 'M007 · Unchecked · × 1')
assert.equal(accessoryInfo('LGN112 · Ute', {equipment_id:'id'}).detail, 'LGN112 · Unchecked · × 1')

const pod = {name:'Pod', quantity:1, equipment_id:'pod', removable:true}
assert.equal(kitPayload(kitDraft({kit_items:[pod]}))[0].removable,true)
assert.equal(kitPayload(kitDraft({kit_items:[pod]}))[0].permanent,undefined)
