const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const ts=require('typescript')
const React=require('react')
const helper={}
const compile=file=>ts.transpileModule(fs.readFileSync(path.join(__dirname,'../',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText
vm.runInNewContext(compile('src/lib/tool/warehouse-map.ts'),{exports:helper})
let state=[],cursor=0
const reactState={useRef:value=>({current:value}),useState:initial=>{const i=cursor++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],value=>state[i]=typeof value==='function'?value(state[i]):value]}}
const calls=[]
const layout={warehouse_id:'QLD',title:'QLD',revision:1,configured:true,container_presets:['GPC07','C01'],sections:helper.mapSections.map(({bays,levels,...section})=>section)}
const output={}
vm.runInNewContext(compile('app/warehouse-layout.tsx'),{exports:output,require:name=>{
 if(name==='lib/hook/draft-history')return require('./support/source.cjs').source('src/lib/hook/draft-history.ts',{react:reactState})
 if(name==='component/term-editor')return {TermEditor:'TermEditor'}
 if(name==='route/path')return {PATH:{WAREHOUSE_MAP:'/warehouse-map'}}
 if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
 if (name === 'react/jsx-runtime')return require(name)
 if(name==='react')return reactState
 if(name==='react-native')return {View:'View',ScrollView:'ScrollView',Pressable:'Pressable'}
 if(name==='expo-router')return {useLocalSearchParams:()=>({}),useRouter:()=>({back(){},setParams(){}})}
 if(name==='@tanstack/react-query')return {useQueryClient:()=>({invalidateQueries:async()=>{}})}
 if(name==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({bottom:34})}
 if(name==='state/auth')return {useAuth:()=>({user:{role:'admin'}}),isStaff:()=>true,isRegionalManager:()=>false}
 if(name==='lib/api')return {api:async(url,options)=>{calls.push({url,...options})}}
 if(name==='lib/hook')return {useApi:()=>({data:layout})}
 if(name==='lib/tool/warehouse-map')return helper
 if(name==='component/ui')return new Proxy({}, {get:(_,key)=>key==='useToast'?()=>()=>{}:key})
 if(name==='design/theme')return {spacing:{},useTheme:()=>({colors:{}})}
 throw Error(name)
}})
function nodes(tree){if(Array.isArray(tree))return tree.flatMap(nodes);return React.isValidElement(tree)?[tree,...nodes(tree.props.children)]:[]}
function render(){cursor=0;const root=output.default();const form=nodes(root).find(n=>typeof n.type==='function');return form.type(form.props)}
function field(label){const node=nodes(render()).find(n=>n.props.label===label);assert.ok(node,'Missing '+label);return node.props}
function byID(id){const node=nodes(render()).find(n=>(n.props.testID===id || n.props.testIDPrefix===id));assert.ok(node,'Missing '+id);return node.props}
async function main(){
 byID('layout-view').onChange('storeroom')
 assert.equal(nodes(render()).filter(n=>n.props.accessibilityLabel?.startsWith('Edit SEC')).length,0)
 byID('layout-add-storeroom').onPress()
 field('Positions on each level, bottom to top').onChangeText('3, 2')
 assert.equal(byID('layout-view').value,'storeroom')
 assert.equal(nodes(render()).filter(n=>n.props.accessibilityLabel?.startsWith('Edit SEC')).length,0)
 byID('layout-view').onChange('warehouse')
 assert.equal(nodes(render()).filter(n=>n.props.accessibilityLabel?.startsWith('Edit STOREROOM')).length,0)
 byID('layout-add-container').onPress()
 field('Location ID').onChangeText('gpc07')
 field('Nickname / display name').onChangeText('Satellite storage')
 field('Container size / description').onChangeText('20 ft')
 field('Positions on each level, bottom to top').onChangeText('2, 3')
 byID('layout-add-yard').onPress()
 field('Number of yard positions').onChangeText('4')
 byID('layout-sis-container-set').onPress()
 const button=nodes(render()).find(n=>n.props.title?.startsWith('Save layout &'))
 await button.props.onPress()
 const saved=calls[0]
 assert.equal(saved.url,'/warehouse-layout/QLD')
 assert.equal(saved.body.expected_revision,1)
 assert.deepEqual(Array.from(saved.body.sections.find(s=>s.kind==='storeroom').bays_per_level),[3,2])
 assert.deepEqual(JSON.parse(JSON.stringify(saved.body.sections.slice(0,4))),JSON.parse(JSON.stringify(layout.sections)),'Existing rack geometry stays unchanged')
 const container=saved.body.sections.find(s=>s.code==='GPC07')
 assert.equal(container.kind,'container')
 assert.equal(container.name,'Satellite storage')
 assert.equal(container.size,'20 ft')
 assert.deepEqual(Array.from(container.bays_per_level),[2,3])
 assert.deepEqual(Array.from(saved.body.sections.find(s=>s.kind==='yard').bays_per_level),[4])
 assert.equal(saved.body.sections.filter(s=>s.code==='GPC07').length,1,'Preset must preserve an existing customized container')
 assert.ok(saved.body.sections.some(s=>s.code==='C01'))
 for(let i=0;i<saved.body.sections.length;i++)for(let j=i+1;j<saved.body.sections.length;j++){
  const a=saved.body.sections[i],b=saved.body.sections[j]
  if (helper.sectionView(a) !== helper.sectionView(b)) continue
  assert.ok(!(a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height),'New areas must not overlap existing ones')
 }
 console.log('Container/yard editor adds, custom IDs/names/sizes, internal positions, duplicate-safe presets and scoped publication passed.')
}
main().catch(e=>{console.error(e);process.exitCode=1})
