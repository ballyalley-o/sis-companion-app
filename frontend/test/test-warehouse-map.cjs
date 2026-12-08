const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const output = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/lib/tool/warehouse-map.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText
const helpers = {}
new Function('exports', output)(helpers)
const { baysOnLevel, locateBin, mapSections, rackOffset } = helpers
for (const section of mapSections) {
  for (let level = 1; level <= section.levels; level++) {
    const numbers = helpers.bayNumbers(section, level)
    assert.equal(numbers.length, baysOnLevel(section, level))
    for (const bay of numbers) assert.ok(locateBin(`${section.code}-L${level}-B${bay}`))
    assert.equal(locateBin(`${section.code}-L${level}-B${numbers.at(-1) + 1}`), null)
  }
}
for (const code of ['QLD-A01', 'SEC2-L3-B1', 'SEC4-L1-B04', 'SEC4-L2-B04', 'SEC4-L2-B11', 'SEC1-L0-B1', null]) assert.equal(locateBin(code), null)
assert.equal(locateBin(' sec3-l4-b12 ').code, 'SEC3-L4-B12')
assert.ok(rackOffset('SEC1-L1-B15', 350) > rackOffset('SEC1-L1-B1', 350))
const sec4 = mapSections.find(section => section.code === 'SEC4')
assert.deepEqual(helpers.bayNumbers(sec4, 1), [5,6,7,8,9,10,11,12,13,14])
assert.deepEqual(helpers.bayNumbers(sec4, 2), [5,6,7,8,9,10])
assert.equal(helpers.baySpan(sec4, 1, 11), 2)
assert.equal(helpers.baySpan(sec4, 2, 6), 1)
assert.equal(helpers.bayLeft(sec4,1,6), helpers.bayLeft(sec4,4,6))
assert.ok(rackOffset('SEC4-L1-B14',350) > rackOffset('SEC4-L1-B05',350))
assert.equal(rackOffset('unmapped', 350), 0)
console.log('Warehouse section boundaries, SEC4 level counts and target scrolling passed.')

const { binEmphasis } = helpers
assert.equal(binEmphasis({ content_count: 0 }).opacity, 0.32)
assert.equal(binEmphasis({ content_count: 2 }).opacity, 1)
assert.equal(binEmphasis({ content_count: 0 }, true).opacity, 1, 'Selected empty bin must keep its radar visible')
assert.equal(binEmphasis(undefined).opacity, 0.6, 'Unknown positions must not claim to be empty')
assert.equal(binEmphasis({ content_count: 1, sku_count: 0 }).occupied, true, 'Stored equipment/pallets occupy bins without stock')
console.log('Occupied, empty, unknown and selected bin emphasis passed.')

assert.equal(helpers.binCode('SEC1', 1, 1), 'SEC1-L1-B01')
assert.equal(locateBin('SEC1-L1-B1').code, 'SEC1-L1-B01')
const custom = helpers.layoutSections({ sections: [{code: 'SEC9', area: 'Operations', bays_per_level: [2, 1, 3, 4, 5], x: 0, y: 0, width: 300, height: 100, color: '#123456'}] })
assert.equal(locateBin('SEC9-L5-B05', custom).bay, 5)
assert.equal(locateBin('SEC9-L2-B02', custom), null)
assert.equal(locateBin('SEC1-L1-B01', custom), null)
assert.ok(rackOffset('SEC9-L5-B05', 200, custom) > 0)
console.log('Padded bin codes and independent custom section/level layouts passed.')

const outdoor = helpers.layoutSections({ sections: [
  {code:'GPC07', kind:'container', name:'GPC07', area:'Container storage', color:'#607D8B', x:30, y:200, width:110, height:90, bays_per_level:[1]},
  {code:'YARD', kind:'yard', name:'Yard', area:'Outdoor storage', color:'#128153', x:200, y:200, width:380, height:90, bays_per_level:[3]},
] })
assert.equal(locateBin('gpc07',outdoor).code,'GPC07')
assert.equal(locateBin('GPC07-L1-B01',outdoor),null,'Legacy shelf locations must not be silently moved into a whole-container bin')
assert.equal(locateBin('YARD-P1',outdoor).code,'YARD-P01')
assert.equal(locateBin('YARD-P04',outdoor),null)
assert.equal(locateBin('YARD-L1-B01',outdoor),null)
assert.equal(helpers.binCode(outdoor[0],1,1),'GPC07')
assert.equal(helpers.binCode(outdoor[1],1,2),'YARD-P02')
const internal = helpers.layoutSections({sections:[{...outdoor[0], bays_per_level:[4,2]}]})
assert.equal(locateBin('GPC07-L2-B2',internal).code,'GPC07-L2-B02')
assert.equal(locateBin('GPC07',internal),null)
assert.equal(locateBin('GPC07-L2-B03',internal),null)
assert.ok(helpers.detailWidth(outdoor[0]) < helpers.detailWidth(mapSections[0]))
const space = helpers.findLayoutSpace(mapSections,110,90)
assert.ok(space && space.x >= 0 && space.y >= 0)
console.log('Container/yard IDs, internal positions, legacy-boundary safety and automatic non-overlapping placement passed.')

const storeroom = helpers.layoutSections({sections:[{...outdoor[0],code:'STOREROOM',kind:'storeroom',bays_per_level:[3,2]}]})
const all = [...mapSections,...outdoor,...storeroom]
assert.equal(helpers.sectionView({}), 'warehouse', 'Legacy sections default to warehouse')
for (const view of ['warehouse','yard','storeroom']) {
  const visible = all.filter(s=>helpers.sectionView(s)===helpers.locatorView(view))
  assert.ok(visible.length)
  assert.equal(visible.some(s=>s.kind==='storeroom'),view==='storeroom')
}
assert.equal(helpers.locatorView('invalid'), 'warehouse')
const target = locateBin('storeroom-l2-b2', all)
assert.equal(helpers.sectionView(target.section),'storeroom')
assert.equal(target.code,'STOREROOM-L2-B02')
assert.equal(locateBin('STOREROOM-L2-B03',all),null)
assert.equal(helpers.binCode({...storeroom[0],bays:1,levels:1},1,1),'STOREROOM')
assert.deepEqual(helpers.findLayoutSpace(all.filter(s=>helpers.sectionView(s)==='storeroom'),240,140), helpers.findLayoutSpace(storeroom,240,140))
console.log('Three independent locator views, direct-view parsing and unchanged storeroom position identities passed.')
