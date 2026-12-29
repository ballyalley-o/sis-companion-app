const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const React = require('react')
let state = [], cursor = 0, calls = [], fail = false, counter = 0
const helper = {}
new Function('exports', ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../src/lib/tool/bin-search.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(helper)
const cache = new Map()
function loadSource(file) {
  if (cache.has(file)) return cache.get(file)
  const exported = {}
  cache.set(file, exported)
  const output = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText
  vm.runInNewContext(output, { exports: exported, require: resolve })
  return exported
}
function resolve(name) {
  if (name === "feature/draft/catalogue") return { DraftControls: "DraftControls", useCatalogueDraft: () => ({}) }
  if (name === 'lib/tool/bin-search') return helper
  if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
  if (name === 'react/jsx-runtime') return require(name)
  if (name === 'react') return { useRef: initial => { const i = cursor++; if (!(i in state)) state[i] = { current: initial }; return state[i] }, useEffect: () => {}, useState: initial => {
    const i = cursor++
    if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial
    return [state[i], value => state[i] = typeof value === 'function' ? value(state[i]) : value]
  } }
  if (name === 'react-native') return { View:'View', ScrollView:'ScrollView', Pressable:'Pressable', Platform:{OS:'web'} }
  if (name === 'expo-router') return { useLocalSearchParams: () => ({}), useRouter: () => ({ replace() {}, push() {} }) }
  if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ bottom: 0 }) }
  if (name === '@tanstack/react-query') return { useQueryClient: () => ({ invalidateQueries: async () => {} }) }
  if (name === 'lib/api') return { uid: () => 'creation-ref-'+counter++, api: async (url, options) => { if (url === '/location-preference') return {ok:true}; if (url.startsWith('/product-sku?')) return { conflict: null, can_archive: false, archive_blocker: null }; calls.push({url, ...options}); if (fail) throw Error('Interrupted'); return {id:'new'} } }
  if (name === 'lib/hook') return { useApi: url => ({ refetch: async()=>{}, data: url?.startsWith('/bins?') ? [{id:'b1',code:'SEC1-L1-B01',on_map:true}, {id:'shelf',code:'STOREROOM-SHELF',on_map:true,location_kind:'storeroom'}, {id:'storage',code:'STOREROOM-STOCK',on_map:true,location_kind:'storeroom'}, ...Array.from({length:6}, (_,i)=>({id:'sec4-'+i,code:'SEC4-L2-B'+String(i+5).padStart(2,'0'),on_map:true}))] : url === '/inventory-mode' ? {provider:'internal'} : url?.startsWith('/warehouse-layout/') ? {revision:3,configured:true,sections:[{code:'SEC4',bays_per_level:[8,8,14,14]}]} : null }) }
  if (name === 'state/auth') return { useAuth: () => ({user:{role:'admin'}}), isStaff: () => true, isRegionalManager: () => false }
  if (name === 'component/term-editor') return {TermEditor:'TermEditor'}
  if (name === 'component/date-field') return { DateField: 'Field' }
    if (name === 'component/ui') return new Proxy({}, { get: (_, key) => key === 'useToast' ? () => () => {} : key })
  if (name === 'design/theme') return { spacing:{}, useTheme: () => ({colors:{}}) }
  if (name === 'route/path') return {PATH:{}}
  if (name === 'feature/order/component/consignment-scanner') return {ConsignmentScanner:'ConsignmentScanner'}
  if (name === 'feature/product/component/warehouse-transfer') return {WarehouseTransferList:'WarehouseTransferList'}
  if (name === 'feature/preset/component/preset-field') return {PresetField:'PresetField'}
  if (name.startsWith('feature/') || name === 'component/generated-code-field') {
    const source = require('node:path').join(__dirname, '../src', name)
    return loadSource(fs.existsSync(source+'.tsx') ? source+'.tsx' : source+'.ts')
  }
  throw Error(name)
}
const component = loadSource(require('node:path').join(__dirname, '../app/stock-edit.tsx'))
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes)
  if (React.isValidElement(tree) && typeof tree.type === "function") return nodes(tree.type(tree.props))
  return React.isValidElement(tree) ? [tree, ...nodes(tree.props.children)] : []
}
function render() {
  cursor = 0
  const wrapper = component.default()
  return wrapper.type(wrapper.props)
}
function find(key, value) { return nodes(render()).find(n => n.props[key] === value).props }
async function main() {
  find('label', 'SKU').onChangeText('one')
  find('label', 'Name').onChangeText('Product')
  find('testID','starting-stock-input').onChangeText('7')
  await find('title','Create product & stock').onPress()
  assert.equal(calls.length, 0, 'Positive starting stock must have a bin')
  find('testID','stock-bin-search').onChangeText('SEC4-L2')
  assert.equal(nodes(render()).filter(n => n.props.testID?.startsWith('stock-bin-suggestion-')).length, 6)
  find('testID','stock-bin-search').onChangeText('sec1 l1 b1')
  find('testID','stock-bin-suggestion-SEC1-L1-B01').onPress()
  find('testID','stock-bin-search').onChangeText('does not exist')
  await find('title','Create product & stock').onPress()
  assert.equal(calls.length, 0, 'Editing a selected code must clear its previous bin ID')
  find('testID','stock-bin-search').onChangeText('sec1 l1 b1')
  find('testID','stock-bin-suggestion-SEC1-L1-B01').onPress()
  fail = true
  await find('title','Create product & stock').onPress()
  fail = false
  await find('title','Create product & stock').onPress()
  assert.equal(calls.length, 2)
  assert.equal(calls[0].body.client_ref, calls[1].body.client_ref)
  assert.equal(calls[1].body.opening_stock.quantity, 7)
  assert.equal(calls[1].body.opening_stock.bin_id, 'b1')
  assert.equal(calls[1].body.opening_stock.warehouse_id, 'QLD')
  state = []
  find('label', 'SKU').onChangeText('two')
  find('label', 'Name').onChangeText('No stock yet')
  await find('title','Create product & stock').onPress()
  assert.equal(calls.at(-1).body.opening_stock.quantity, 0)
  assert.equal(calls.at(-1).body.opening_stock.bin_id, null)
  calls=[]
  await find('testID','stock-setup-locations').onPress()
  assert.equal(calls[0].url,'/warehouse-layout/QLD/setup')
  assert.equal(calls[0].body.expected_revision,3)
  assert.equal(calls[0].body.sec4_revision,true)
  assert.equal(calls[0].body.include_outdoor,true)
  assert.equal(calls[0].body.include_storeroom,true)
  state=[]
  calls=[]
  find('testIDPrefix','product-mode').onChange('variant')
  find('label','Name').onChangeText('50mm PVC screen')
  for (let index=0;index<3;index++) find('testID','variant-sku-'+index).onChangeText('PVC50-'+index)
  find('testID','variant-quantity-0').onChangeText('5')
  await find('title','Create variants & stock').onPress()
  assert.equal(calls.length,0,'Variant quantities also require a selected bin')
  find('testID','stock-bin-suggestion-SEC1-L1-B01').onPress()
  await find('title','Create variants & stock').onPress()
  assert.equal(calls[0].url,'/product-variant')
  assert.equal(calls[0].body.variants.length,3)
  assert.equal(calls[0].body.variants[0].value,'1m')
  assert.equal(calls[0].body.variants[1].value,'1.5m')
  assert.equal(calls[0].body.variants[2].value,'3m')
  assert.equal(calls[0].body.variants[0].quantity,5)
  state=[]
  calls=[]
  find('label','SKU').onChangeText('PVC-SPLIT')
  find('label','Name').onChangeText('Split stock')
  find('testID','stock-bin-search').onChangeText('STOREROOM-SHELF')
  find('testID','stock-bin-suggestion-STOREROOM-SHELF').onPress()
  find('testID','starting-stock-input').onChangeText('5')
  find('testID','add-opening-location').onPress()
  assert.ok(nodes(render()).some(node=>node.props.testID==='remove-opening-shelf'))
  find('testID','stock-bin-search').onChangeText('STOREROOM-STOCK')
  find('testID','stock-bin-suggestion-STOREROOM-STOCK').onPress()
  find('testID','starting-stock-input').onChangeText('20')
  await find('title','Create product & stock').onPress()
  assert.equal(calls[0].body.opening_stock,undefined)
  assert.deepEqual(Array.from(calls[0].body.opening_locations, row=>row.quantity),[5,20])
  assert.deepEqual(Array.from(calls[0].body.opening_locations, row=>row.bin_id),['shelf','storage'])
  console.log('Starting stock, required location, zero balance and stable retry reference passed.')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
