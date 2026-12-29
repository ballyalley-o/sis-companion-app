const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
let product = null, review = { conflict: null, can_archive: false, archive_blocker: null }, race = false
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
  if (name === "feature/draft/catalogue") return { useCatalogueDraft: () => ({}) }
  if (name === 'lib/tool/bin-search') return helper
  if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
  if (name === 'react/jsx-runtime') return require(name)
  if (name === 'react') return { useState: initial => {
    const i = cursor++
    if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial
    return [state[i], value => state[i] = typeof value === 'function' ? value(state[i]) : value]
  } }
  if (name === 'react-native') return { View:'View', ScrollView:'ScrollView', Pressable:'Pressable', Platform:{OS:'web'} }
  if (name === 'expo-router') return { useLocalSearchParams: () => ({}), useRouter: () => ({ replace() {}, push() {} }) }
  if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ bottom: 0 }) }
  if (name === '@tanstack/react-query') return { useQueryClient: () => ({ invalidateQueries: async () => {} }) }
  if (name === 'lib/api') return { uid: () => 'creation-ref-'+counter++, api: async (url, options) => { if (url === '/location-preference') return {ok:true}; if (url.startsWith('/product-sku?')) return review; calls.push({url, ...options}); if (race) { race = false; throw Object.assign(Error('Collision'), {detail:{code:'sku_conflict', product:{id:'old',sku:'USED',name:'Old'}}}) } if (fail) throw Error('Interrupted'); return {id:'new'} } }
  if (name === 'lib/hook') return { useApi: url => ({ refetch: async()=>{}, data: url?.startsWith('/bins?') ? [{id:'b1',code:'SEC1-L1-B01',on_map:true}, {id:'shelf',code:'STOREROOM-SHELF',on_map:true,location_kind:'storeroom'}, {id:'storage',code:'STOREROOM-STOCK',on_map:true,location_kind:'storeroom'}, ...Array.from({length:6}, (_,i)=>({id:'sec4-'+i,code:'SEC4-L2-B'+String(i+5).padStart(2,'0'),on_map:true}))] : url === '/inventory-mode' ? {provider:'internal'} : url?.startsWith('/warehouse-layout/') ? {revision:3,configured:true,sections:[{code:'SEC4',bays_per_level:[8,8,14,14]}]} : url?.startsWith('/products/') ? product : null }) }
  if (name === 'state/auth') return { useAuth: () => ({user:{role:'admin'}}), isStaff: () => true, isRegionalManager: () => false }
  if (name === 'component/date-field') return { DateField: 'Field' }
    if (name === 'component/ui') return new Proxy({}, { get: (_, key) => key === 'useToast' ? () => () => {} : key })
  if (name === 'design/theme') return { spacing:{}, useTheme: () => ({colors:{}}) }
  if (name === 'route/path') return {PATH:{}}
  if (name.startsWith('feature/')) {
    const source = require('node:path').join(__dirname, '../src', name)
    return loadSource(fs.existsSync(source+'.tsx') ? source+'.tsx' : source+'.ts')
  }
  throw Error(name)
}

const hook = loadSource(require('node:path').join(__dirname, '../src/feature/product/hook/use-product-form.ts'))
let props = {}
function render() { cursor = 0; return hook.useProductForm(props) }
function reset(existing = null, addVariant = false) {
  state = []; calls = []; product = existing; props = existing ? { id: existing.id, addVariant } : {}
  review = { conflict: null, can_archive: false, archive_blocker: null }
}
const suite = ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, 'product-flow.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
new Function('assert', 'render', 'reset', 'getCalls', 'setReview', 'setRace', 'setFail', suite)(assert, render, reset, () => calls, value => review = value, () => race = true, value => fail = value)
