const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const React = require('react')
let state = []
let cursor = 0
let pick = 0
let refreshed = 0
const calls = []
const exported = {}
const compile = file => ts.transpileModule(fs.readFileSync(path.join(__dirname, '../', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText
vm.runInNewContext(compile('src/feature/equipment/component/equipment-linked-import.tsx'), {
  exports: exported,
  require: name => {
    if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
    if (name === 'react/jsx-runtime') return require(name)
    if (name === 'react') return { useState: initial => {
      const index = cursor++
      if (!(index in state)) state[index] = initial
      return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value }]
    } }
    if (name === 'react-native') return { View: 'View' }
    if (name === '@tanstack/react-query') return { useQueryClient: () => ({ invalidateQueries: async () => refreshed++ }) }
    if (name === 'feature/equipment/service/equipment-csv') return { pickRegistryCsv: async () => ({ csv_text: ++pick === 1 ? 'LOG' : 'TRACKER', filename: `file-${pick}.csv` }) }
    if (name === 'lib/api') return { api: async (url, options) => {
      calls.push({ url, body: options.body })
      if (url.endsWith('/import')) return { handovers_created: ['0001'], trackers_updated: ['TRUCK'] }
      const resolved = options.body.resolutions.TRUCK === 'returned'
      return { preview_hash: (resolved ? 'b' : 'a').repeat(64), handover_count: 1, tracker_count: 1, errors: resolved ? [] : [{ kit_id: 'TRUCK', message: 'Choose a resolution' }], conflicts: [{ kit_id: 'TRUCK', record_number: '0028', tracker_status: 'Signed out', handover_action: 'Returned' }] }
    } }
    if (name === 'component/ui') return new Proxy({}, { get: (_, key) => key === 'useToast' ? () => () => {} : key })
    if (name === 'design/theme') return { spacing: {} }
    throw Error('Unexpected module ' + name)
  },
})
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes)
  if (!React.isValidElement(tree)) return []
  return [tree, ...nodes(tree.props.children)]
}
function find(tree, type, predicate) {
  const node = nodes(tree).find(node => node.type === type && predicate(node.props))
  assert.ok(node, 'Missing ' + type)
  return node.props
}
const button = (tree, title) => find(tree, 'Button', props => props.title === title)
const render = () => { cursor = 0; return exported.EquipmentLinkedImport({}) }
async function main() {
  let tree = render()
  button(tree, 'Import linked CSVs').onPress()
  tree = render()
  await button(tree, 'Choose Handover Log CSV').onPress()
  tree = render()
  await button(tree, 'Choose Loan Tracker CSV').onPress()
  tree = render()
  await button(tree, 'Preview links').onPress()
  tree = render()
  assert.equal(button(tree, 'Import linked records').disabled, true)
  assert.equal(calls.filter(call => call.url.endsWith('/import')).length, 0)
  find(tree, 'ChipRow', props => props.testIDPrefix === 'linked-resolution-TRUCK').onChange('returned')
  tree = render()
  assert.equal(button(tree, 'Import linked records').disabled, true, 'Changing a resolution requires a new preview')
  await button(tree, 'Preview links').onPress()
  tree = render()
  assert.equal(button(tree, 'Import linked records').disabled, false)
  await button(tree, 'Import linked records').onPress()
  const request = calls.at(-1)
  assert.equal(request.body.handover_csv, 'LOG')
  assert.equal(request.body.tracker_csv, 'TRACKER')
  assert.equal(request.body.resolutions.TRUCK, 'returned')
  assert.equal(request.body.preview_hash, 'b'.repeat(64))
  assert.equal(refreshed, 1)
  const dateExports = {}
  vm.runInNewContext(compile('src/lib/type/equipment-handover.ts'), { exports: dateExports })
  const dateOnly = dateExports.recordDate('2026-11-07')
  assert.ok(dateOnly.includes('2026'))
  assert.ok(!dateOnly.includes(':') && !dateOnly.includes('AM') && !dateOnly.includes('PM'), 'Date-only events must not invent a time')
  assert.equal(dateExports.recordDate(null), '—')
  console.log('Linked-file validation, explicit return resolution, re-preview binding, confirmation and date-only display passed.')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
