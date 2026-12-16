const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const React = require('react')
let platform = 'web'
let selected = { canceled: false, assets: [{ name: 'registry.csv', size: 200, uri: 'file:///registry.csv', file: { text: async () => 'CSV source text' } }] }
let shared = 0
let downloaded = 0
let deleted = 0
let exportedWarehouse
const nativeFile = class {
  constructor(...parts) { this.uri = parts.join('/'); this.exists = true }
  async text() { return 'Native CSV source' }
  write(bytes) { assert.ok(bytes.byteLength > 0) }
  delete() { deleted++ }
}
function compile(file) {
  return ts.transpileModule(fs.readFileSync(path.join(__dirname, '../', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText
}
const helper = {}
vm.runInNewContext(compile('src/feature/equipment/service/equipment-csv.ts'), {
  exports: helper, Uint8Array, setTimeout: callback => callback(),
  URL: { createObjectURL: () => 'blob:csv', revokeObjectURL() {} },
  document: { createElement: () => ({ click: () => downloaded++, remove() {} }), body: { appendChild() {} } },
  require: name => {
    if (name === 'react-native') return { Platform: { get OS() { return platform } } }
    if (name === 'expo-file-system') return { File: nativeFile, Paths: { cache: 'cache' } }
    if (name === 'expo-document-picker') return { getDocumentAsync: async options => { assert.equal(options.copyToCacheDirectory, true); return selected } }
    if (name === 'expo-sharing') return { isAvailableAsync: async () => true, shareAsync: async (_, options) => { assert.equal(options.mimeType, 'text/csv'); shared++ } }
    if (name === 'lib/api') return { equipmentCsvResponse: async warehouse => { exportedWarehouse = warehouse; return { blob: async () => ({}), arrayBuffer: async () => new Uint8Array([65, 66]).buffer } } }
    throw Error('Unexpected module ' + name)
  },
})
let state = []
let cursor = 0
let invalidated = 0
const calls = []
let errors = []
const component = {}
vm.runInNewContext(compile('src/feature/equipment/component/equipment-csv-import.tsx'), {
  exports: component,
  require: name => {
    if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
    if (name === 'react/jsx-runtime') return require(name)
    if (name === 'react') return { useState: initial => {
      const i = cursor++
      if (!(i in state)) state[i] = initial
      return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value }]
    } }
    if (name === 'react-native') return { View: 'View' }
    if (name === '@tanstack/react-query') return { useQueryClient: () => ({ invalidateQueries: async () => invalidated++ }) }
    if (name === 'feature/equipment/service/equipment-csv') return { pickRegistryCsv: async () => ({ csv_text: 'Exact selected file', filename: 'registry.csv' }) }
    if (name === 'lib/api') return { api: async (url, options) => {
      calls.push({ url, ...options })
      return url.endsWith('preview') ? { preview_hash: 'h'.repeat(64), create_count: 1, skip_count: 0, errors, items: [{ row: 2, code: 'KIT-01', name: 'Kit', action: 'create' }] } : { created: ['KIT-01'], skipped: [], failed: [], complete: true }
    } }
    if (name === 'component/ui') return new Proxy({}, { get: (_, name) => name === 'useToast' ? () => () => {} : name })
    if (name === 'design/theme') return { spacing: {} }
    throw Error('Unexpected module ' + name)
  },
})
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes)
  if (!React.isValidElement(tree)) return []
  return [tree, ...nodes(tree.props.children)]
}
function render() { cursor = 0; return component.EquipmentCsvImport({}) }
function button(tree, title) {
  const node = nodes(tree).find(n => n.type === 'Button' && n.props.title === title)
  assert.ok(node, 'Missing button ' + title)
  return node.props
}
async function main() {
  assert.equal((await helper.pickRegistryCsv()).csv_text, 'CSV source text')
  selected = { ...selected, assets: [{ name: 'not-csv.xlsx', uri: 'file:///wrong' }] }
  await assert.rejects(helper.pickRegistryCsv(), /\.csv/)
  selected = { canceled: true }
  assert.equal(await helper.pickRegistryCsv(), null)
  await helper.exportRegistryCsv('NSW')
  assert.equal(downloaded, 1)
  assert.equal(exportedWarehouse, 'NSW')
  platform = 'ios'
  selected = { canceled: false, assets: [{ name: 'registry.csv', uri: 'file:///registry.csv' }] }
  assert.equal((await helper.pickRegistryCsv()).csv_text, 'Native CSV source')
  await helper.exportRegistryCsv('QLD')
  assert.equal(shared, 1)
  assert.equal(deleted, 1)
  let tree = render()
  await button(tree, 'Import CSV').onPress()
  assert.equal(calls.length, 1, 'Choosing a file must only preview, not import')
  tree = render()
  assert.equal(button(tree, 'Import 1 new equipment').disabled, false)
  await button(tree, 'Import 1 new equipment').onPress()
  assert.equal(calls.at(-1).url, '/equipment-csv/import')
  assert.equal(calls.at(-1).body.preview_hash, 'h'.repeat(64))
  assert.equal(calls.at(-1).body.csv_text, 'Exact selected file')
  assert.equal(invalidated, 1)
  state = []; errors = [{ row: 2, message: 'Missing Kit ID' }]
  tree = render()
  await button(tree, 'Import CSV').onPress()
  tree = render()
  const before = calls.length
  assert.equal(button(tree, 'Import 1 new equipment').disabled, true)
  await button(tree, 'Import 1 new equipment').onPress()
  assert.equal(calls.length, before, 'Row errors must prevent import')
  console.log('CSV web/native selection and export, explicit import confirmation, preview binding and error blocking passed.')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
