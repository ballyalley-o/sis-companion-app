const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const exported = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../src/feature/equipment/model/pagination.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exported })
const { equipmentPage, changeEquipmentPage } = exported
const state = { scope: 'all', page: 4 }
assert.equal(equipmentPage(state, 'search:trailer'), 1)
assert.equal(equipmentPage(state, 'all'), 4)
const next = changeEquipmentPage(state, 'search:trailer', page => page + 1)
assert.equal(next.page, 2)
assert.equal(equipmentPage(next, 'search:trailer'), 2)
assert.equal(equipmentPage(next, 'warehouse:NSW'), 1)
assert.equal(changeEquipmentPage(state, 'all', 0).page, 1)
console.log('Equipment query changes reset the cursor before fetching; paging stays within the current search.')
