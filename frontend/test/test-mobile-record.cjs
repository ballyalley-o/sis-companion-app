const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const React = require('react')
const product = { id:'p1', sku:'SKU1', name:'Product', description:'Long product description', totals:{QLD:0}, reorder_level:2, unit:'ea', locations:[{bin_code:'SEC1-L1-B01',qty:0}] }
const equipment = { id:'e1', code:'KIT1', name:'Satellite kit', status:'checked_out', warehouse_id:'QLD', category:'Communications', current_loan:{driller_name:'Collector',rig_number:'R1',due_at:'2026-12-10'} }
function harness(file, row) {
  let state = [], cursor = 0, width = 390
  const push = []
  const exported = {}
  const ui = new Proxy({}, { get: (_, key) => key })
  const source = fs.readFileSync(path.join(__dirname, '../app/(tab)',file), 'utf8')
  vm.runInNewContext(ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText, {exports:exported,require:name => {
    if (name === 'component/appearance-shortcut') return { AppearanceShortcut: 'AppearanceShortcut' }
    if (name === 'react/jsx-runtime') return require(name)
    if (name === 'react') return { useEffect() {}, useState: initial => {
      const i = cursor++
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial
      return [state[i], value => state[i] = typeof value === 'function' ? value(state[i]) : value]
    } }
    if (name === 'react-native') return {...ui, View:'View',Pressable:'Pressable',FlatList:'FlatList',RefreshControl:'RefreshControl',TextInput:'TextInput',useWindowDimensions:()=>({width})}
    if (name === 'expo-router') return {useRouter:()=>({push:value=>push.push(value)}),useLocalSearchParams:()=>({})}
    if (name === 'react-native-safe-area-context') return {useSafeAreaInsets:()=>({top:0,bottom:34})}
    if (name === 'state/auth') return {useAuth:()=>({user:{role:'driller',warehouse_id:'QLD'}}),isStaff:()=>false,isRegionalManager:()=>false}
    if (name === 'lib/hook') return {fmtDate:value=>value,useApi:url=>({data:url === '/inventory-mode' ? {provider:'internal'} : [row,{...row,id:'second',sku:'SKU2',code:'KIT2'}],refetch() {}})}
    if (name === 'design/theme') return {fonts:{},radius:{},spacing:{sm:8,md:12,lg:20,xl:28},makeStyles:()=>()=>({}),useTheme:()=>({colors:{}})}
    if (name === 'route/path') return {PATH:{PRODUCT_DETAIL:'/product',EQUIPMENT_DETAIL:'/equipment'}}
    if (name === 'config/navigation') return {usesNativeTab:false}
    if (name === 'component/ui' || name === 'component/suggest' || name === 'component/equipment-workspace') return ui
    throw Error(name)
  }})
  function render() {
    cursor=0
    let tree=exported.default()
    if (typeof tree.type === 'function') tree=tree.type(tree.props)
    const list=nodes(tree).find(n=>n.type==='FlatList')
    return list.props.data.map(item=>list.props.renderItem({item}))
  }
  return {render,push,desktop:()=>width=1200}
}
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes)
  return React.isValidElement(tree) ? [tree,...nodes(tree.props.children)] : []
}
function byID(tree,id) { const node=nodes(tree).find(n=>n.props.testID===id);assert.ok(node,'Missing '+id);return node.props }
function button(tree,title) {const node=nodes(tree).find(n=>n.type==='Button'&&n.props.title===title);assert.ok(node,'Missing '+title);return node.props}
for (const [file,row,prefix,first,second] of [['stock.tsx',product,'product','SKU1','SKU2'],['equipment.tsx',equipment,'equipment','e1','second']]) {
  const h=harness(file,row)
  let tree=h.render()
  assert.equal(byID(tree,`${prefix}-toggle-${first}`).accessibilityState.expanded,false)
  assert.ok(!nodes(tree).some(n=>n.props.testID===`${prefix}-expanded-${first}`))
  byID(tree,`${prefix}-toggle-${first}`).onPress()
  tree=h.render()
  assert.equal(h.push.length,0,'Expansion must not navigate')
  assert.ok(byID(tree,`${prefix}-expanded-${first}`))
  button(tree,prefix==='product'?'View product':'View equipment').onPress()
  assert.equal(h.push.at(-1).params.id,row.id)
  byID(tree,`${prefix}-toggle-${second}`).onPress()
  tree=h.render()
  assert.ok(!nodes(tree).some(n=>n.props.testID===`${prefix}-expanded-${first}`),'Only one row can expand at once')
  assert.ok(byID(tree,`${prefix}-expanded-${second}`))
  byID(tree,`${prefix}-toggle-${second}`).onPress()
  assert.ok(!nodes(h.render()).some(n=>n.props.testID===`${prefix}-expanded-${second}`))
  h.desktop()
  tree=h.render()
  assert.ok(!nodes(tree).some(n=>n.type==='Pressable'),'Desktop retains existing full cards')
  nodes(tree).find(n=>n.type==='Card').props.onPress()
  assert.equal(h.push.at(-1).params.id,row.id)
}
console.log('Mobile product/driller summaries, accessible expand/collapse, single open row, detail links and desktop cards passed.')
