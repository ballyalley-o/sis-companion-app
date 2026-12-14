const assert=require('node:assert/strict')
const React=require('react')
const {source}=require('./support/source.cjs')
let state=[],cursor=0,requests=[],navigation
const ui=new Proxy({}, {get:(_,key)=>key})
const {ExistingVariant}=source('src/feature/product/component/existing-variant.tsx',{
 react:{useState(initial){const i=cursor++;if(!(i in state))state[i]=initial;return[state[i],value=>state[i]=value]}},
 'react-native':{View:'View',Pressable:'Pressable'},
 'expo-router':{useRouter:()=>({push:value=>navigation=value})},
 'component/ui':ui,
 'design/theme':{spacing:{},useTheme:()=>({colors:{}})},
 'lib/hook':{useApi:url=>{requests.push(url);return{data:{id:url.split('/').at(-1),name:'PVC Splits 1m',sku:'SKU',unit:'ea',reorder_level:3,locations:[{warehouse_id:'QLD',bin_id:'bin',bin_code:'SEC4-L2-B06',qty:12}]}}}},
 'route/path':{PATH:{STOCK_EDIT:'/stock-edit'}},
})
const variants=[{id:'nq',sku:'NQ-SKU',variant_value:'NQ'},{id:'pq',sku:'PQ-SKU',variant_value:'PQ'}]
function nodes(node){return Array.isArray(node)?node.flatMap(nodes):React.isValidElement(node)?[node,...nodes(typeof node.type==='function'?node.type(node.props):node.props.children)]:[]}
function render(disabled=false){cursor=0;requests=[];return nodes(ExistingVariant({variants,warehouse:'QLD',disabled}))}
let tree=render()
assert.equal(requests.length,0,'Collapsed variants must not fetch every product detail')
assert(!tree.some(n=>n.props.testID?.startsWith('existing-variant-detail-')))
tree.find(n=>n.props.testID==='existing-variant-toggle-nq').props.onPress()
tree=render()
assert.deepEqual(requests,['/products/nq'])
assert(!tree.some(n=>['Field','TextInput'].includes(n.type)),'Expanded details must remain read-only')
assert(tree.some(n=>n.props.testID==='existing-variant-detail-nq'))
tree.find(n=>n.props.testID==='existing-variant-edit-nq').props.onPress()
assert.equal(navigation.params.id,'nq')
assert.equal(navigation.params.variant,'0','Explicit edit must not re-enter add-variant mode')
assert.equal(navigation.params.wh,'QLD')
tree.find(n=>n.props.testID==='existing-variant-toggle-pq').props.onPress()
tree=render(true)
assert(!tree.some(n=>n.props.testID==='existing-variant-detail-nq'),'Only one detail section is expanded')
assert.equal(tree.find(n=>n.props.testID==='existing-variant-edit-pq').props.disabled,true)
console.log('Existing variants start collapsed, load one read-only detail at a time, and edit only through an explicit action.')
