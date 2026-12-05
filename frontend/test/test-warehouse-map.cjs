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
    const expected = section.code === 'SEC4' && level <= 2 ? 8 : section.bays
    assert.equal(baysOnLevel(section, level), expected)
    assert.ok(locateBin(`${section.code}-L${level}-B${expected}`))
    assert.equal(locateBin(`${section.code}-L${level}-B${expected + 1}`), null)
  }
}
for (const code of ['QLD-A01', 'SEC2-L3-B1', 'SEC4-L1-B9', 'SEC4-L2-B14', 'SEC1-L0-B1', null]) assert.equal(locateBin(code), null)
assert.equal(locateBin(' sec3-l4-b12 ').code, 'SEC3-L4-B12')
assert.ok(rackOffset('SEC1-L1-B15', 350) > rackOffset('SEC1-L1-B1', 350))
assert.ok(rackOffset('SEC4-L1-B1', 350) > rackOffset('SEC4-L3-B1', 350))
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
