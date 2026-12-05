const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const React = require('react')
let state=[],cursor=0,large=false
const requests=[],printed=[],toast=[]
const fixtures=[
  {id:'b1',code:'SEC1-L1-B01',name:'Blue box',area:'Operations',zone:'North',description:'Small parts',sku_count:0},
  {id:'b2',code:'SEC2-L1-B02',name:'Cable',area:'Consumables',description:'Storeroom',sku_count:1},
  {id:'b3',code:'SEC3-L1-B03',name:'Blue carton',area:'Consumables',description:'Box storage',aliases:['old-location'],sku_count:0},
]
const moduleOutput={}
const compile=file=>ts.transpileModule(fs.readFileSync(path.join(__dirname,'../',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText
vm.runInNewContext(compile('app/bins.tsx'),{exports:moduleOutput,require:name=>{
  if(name==='react/jsx-runtime')return require(name)
  if(name==='react')return {useState:initial=>{const i=cursor++;if(!(i in state))state[i]=initial;return[state[i],value=>state[i]=typeof value==='function'?value(state[i]):value]}}
  if(name==='react-native')return {View:'View',FlatList:'FlatList',RefreshControl:'RefreshControl'}
  if(name==='expo-router')return {useRouter:()=>({push(){}})}
  if(name==='@tanstack/react-query')return {useQueryClient:()=>({invalidateQueries(){}})}
  if(name==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({bottom:34})}
  if(name==='state/auth')return {useAuth:()=>({user:{role:'admin',warehouse_id:'QLD'}})}
  if(name==='route/path')return {PATH:{}}
  if(name==='lib/hook')return {useApi:url=>({data:url.includes('NSW')?[]:large?Array.from({length:237},(_,i)=>({id:'rack-'+i,code:'SEC1-L1-B'+i})):fixtures,refetch(){}})}
  if(name==='lib/api')return {api:async url=>{requests.push(url);return new URL('https://test'+url).searchParams.get('ids').split(',').map(id=>({id,code:id,title:id,data_uri:'data:test'}))}}
  if(name==='lib/tool/label')return {printLabels:async labels=>printed.push(labels)}
  if(name==='component/ui')return new Proxy({}, {get:(_,key)=>key==='useToast'?()=>message=>toast.push(message):key})
  if(name==='design/theme')return {makeStyles:()=>()=>({}),spacing:{lg:16,md:12,sm:8},useTheme:()=>({colors:{}})}
  throw Error(name)
}})
function nodes(tree){if(Array.isArray(tree))return tree.flatMap(nodes);return React.isValidElement(tree)?[tree,...nodes(tree.props.children)]:[]}
function render(){cursor=0;return moduleOutput.default()}
function find(tree,key,value){const node=nodes(tree).find(n=>n.props[key]===value);assert.ok(node,'Missing '+value);return node.props}
function list(tree){return nodes(tree).find(n=>n.type==='FlatList').props}
function search(value){find(render(),'testID','bins-search-input').onChangeText(value);return render()}
async function main(){
  assert.equal(list(render()).data.length,3)
  assert.equal(list(search(' sec1-l1-b1 ')).data[0].id,'b1','Accept unpadded full bin searches')
  assert.equal(list(search('OPERATIONS')).data[0].id,'b1')
  assert.deepEqual(Array.from(list(search('blue box')).data,r=>r.id),['b1','b3'])
  assert.equal(list(search('old-location')).data[0].id,'b3')
  let tree=search('consumables')
  await find(list(tree).ListHeaderComponent,'testID','bins-print-matching').onPress()
  assert.deepEqual(Array.from(printed.at(-1),r=>r.id),['b2','b3'],'Only matching labels print')
  tree=search('missing')
  assert.equal(list(tree).data.length,0)
  const match=find(list(tree).ListHeaderComponent,'testID','bins-print-matching')
  assert.equal(match.disabled,true)
  const before=printed.length
  await match.onPress()
  assert.equal(printed.length,before,'Empty matches cannot print all labels')
  find(tree,'testID','bins-search-clear').onPress()
  assert.equal(list(render()).data.length,3)
  large=true
  requests.length=0
  await find(list(render()).ListHeaderComponent,'testID','bins-print-all').onPress()
  assert.equal(requests.length,3,'Large label jobs are batched')
  assert.equal(printed.at(-1).length,237)
  find(render(),'testIDPrefix','bins-wh').onChange('NSW')
  assert.equal(list(render()).data.length,0,'Search remains scoped to the chosen warehouse')
  console.log('Bin code/title/area/alias search, matching-label printing, empty matches, clear, batching and warehouse scope passed.')
}
main().catch(e=>{console.error(e);process.exitCode=1})
