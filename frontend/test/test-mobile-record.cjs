const assert = require('node:assert/strict')
const React = require('react')
const product = { id:'p1', sku:'SKU1', name:'Product', description:'Long product description', totals:{QLD:0}, reorder_level:2, unit:'ea', locations:[{bin_code:'SEC1-L1-B01',qty:0}] }
const equipment = { id:'e1', code:'KIT1', name:'Satellite kit', status:'checked_out', warehouse_id:'QLD', category:'Communications', current_loan:{driller_name:'Collector',rig_number:'R1',due_at:'2026-12-10'} }
function harness(file, row, management = false) {
  let state = [], cursor = 0, width = 390
  const push = []
  const ui = new Proxy({}, { get: (_, key) => key })
  function dependency(name) {
    if (name === 'component/appearance-shortcut') return { AppearanceShortcut: 'AppearanceShortcut' }
    if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
    if (name === 'react/jsx-runtime') return require(name)
    if (name === 'react') return { useEffect() {}, useState: initial => {
      const i = cursor++
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial
      return [state[i], value => state[i] = typeof value === 'function' ? value(state[i]) : value]
    } }
    if (name === 'react-native') return {...ui, View:'View',Pressable:'Pressable',FlatList:'FlatList',RefreshControl:'RefreshControl',TextInput:'TextInput',useWindowDimensions:()=>({width})}
    if (name === 'expo-router') return {useRouter:()=>({push:value=>push.push(value)}),useLocalSearchParams:()=>({})}
    if (name === 'react-native-safe-area-context') return {useSafeAreaInsets:()=>({top:0,bottom:34})}
    if (name === 'state/auth') return {useAuth:()=>({user:{role:management?'admin':'driller',warehouse_id:'QLD'}}),isStaff:()=>management,isRegionalManager:()=>false}
    if (name === 'lib/hook') return {fmtDate:value=>value,useApi:url=>({data:url === '/inventory-mode' ? {provider:'internal'} : [row,{...row,id:'second',sku:'SKU2',code:'KIT2'}],refetch() {}})}
    if (name === 'design/theme') return {fonts:{},radius:{},spacing:{sm:8,md:12,lg:20,xl:28},makeStyles:()=>()=>({}),useTheme:()=>({colors:{}})}
    if (name === 'route/path') return {PATH:{PRODUCT_DETAIL:'/product',EQUIPMENT_DETAIL:'/equipment',STOCK_EDIT:'/stock-edit',TAB_STOCK:'/stock'}}
    if (name === 'config/navigation') return {usesNativeTab:false}
    if (name === 'component/ui' || name === 'component/suggest' || name === 'feature/equipment/screen/equipment-workspace') return ui
    return undefined
  }
  const names=['react/jsx-runtime','react','react-native','expo-router','react-native-safe-area-context','state/auth','lib/hook','design/theme','route/path','config/navigation','component/ui','component/suggest','feature/equipment/screen/equipment-workspace']
  const mocks=Object.fromEntries(names.map(name=>[name,dependency(name)]))
  mocks['component/help-link']={HelpLink:'HelpLink'}
  mocks['feature/equipment/component/nickname-chip']={NicknameChip:'NicknameChip'}
  mocks['feature/product/component/stock-filter']={StockFilter:'StockFilter'}
  mocks['feature/product/component/stock-table']={StockTable:'StockTable'}
  mocks['component/detail-drawer']={DetailDrawer:'DetailDrawer'}
  mocks['feature/product/screen/product-detail']={ProductDetail:'ProductDetail'}
  const exported=require('./support/source.cjs').source(file==='stock.tsx'?'src/feature/product/screen/stock-list.tsx':'app/(tab)/equipment.tsx',mocks)
  function render() {
    cursor=0
    let tree=exported.default({management})
    if (typeof tree.type === 'function') tree=tree.type(tree.props)
    const list=nodes(tree).find(n=>n.type==='FlatList')
    if(list)return [list.props.ListHeaderComponent,...list.props.data.map(item=>list.props.renderItem({item}))]
    return tree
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
  if(prefix==='product'){const table=nodes(tree).find(n=>n.type==='StockTable');assert.ok(table,'Desktop stock uses the table');const before=h.push.length
    table.props.onOpen(table.props.products[0])
    assert.equal(h.push.length,before)
    const drawer=byID(h.render(),'stock-product-drawer')
    assert.ok(drawer.visible)
    assert.equal(drawer.children.props.id,row.id)
    drawer.onClose()
    assert.equal(byID(h.render(),'stock-product-drawer').visible,false)
  }
  else {assert.ok(!nodes(tree).some(n=>n.type==='Pressable'));nodes(tree).find(n=>n.type==='Card').props.onPress()}
  assert.equal(h.push.at(-1).params.id,row.id)
}
console.log('Mobile product/driller summaries, accessible expand/collapse, single open row, detail links and desktop cards passed.')

const manage=harness('stock.tsx',{...product,locations:[{warehouse_id:'NSW',bin_code:'SEC4-L1-B06',qty:10}]},true)
let managed=manage.render()
byID(managed,'product-toggle-SKU1').onPress()
managed=manage.render()
button(managed,'Edit stock').onPress()
assert.equal(manage.push.at(-1).pathname,'/stock-edit')
assert.equal(manage.push.at(-1).params.wh,'NSW')
manage.desktop()
const managementTable=nodes(manage.render()).find(node=>node.type==='StockTable')
managementTable.props.onOpen(managementTable.props.products[0])
assert.equal(manage.push.at(-1).params.wh,'NSW')
