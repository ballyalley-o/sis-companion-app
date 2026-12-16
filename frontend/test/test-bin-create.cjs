const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),React=require('react')
let state=[],cursor=0,effects=[],params={wh:'NSW',create:'1',code:'SEC1-L1-B1'},user={role:'admin',warehouse_id:'QLD'},calls=[]
const router={setParams:p=>Object.assign(params,p)}
const output={}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/bins.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports:output,require:n=>{
 if(n==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
 if(n==='react/jsx-runtime')return require(n)
 if(n==='react')return {useState:x=>{let i=cursor++;if(!(i in state))state[i]=x;return[state[i],v=>state[i]=v]},useEffect:f=>effects.push(f)}
 if(n==='react-native')return {View:'View',FlatList:'FlatList',RefreshControl:'RefreshControl',Platform:{OS:'web'}}
 if(n==='expo-router')return {useRouter:()=>router,useLocalSearchParams:()=>params}
 if(n==='state/auth')return {useAuth:()=>({user}),isStaff:u=>['admin','manager'].includes(u.role),isRegionalManager:u=>u.role==='manager'}
 if(n==='lib/api')return {api:async(url,options)=>calls.push({url,...options})}
 if(n==='lib/hook')return {useApi:()=>({data:[]})}
 if(n==='@tanstack/react-query')return {useQueryClient:()=>({invalidateQueries(){}})}
 if(n==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({bottom:0})}
 if(n==='design/theme')return {makeStyles:()=>()=>({}),spacing:{},useTheme:()=>({colors:{}})}
 if(n==='component/ui')return new Proxy({}, {get:(_,k)=>k==='useToast'?()=>()=>{}:k})
 return {}
}})
function nodes(t){return Array.isArray(t)?t.flatMap(nodes):React.isValidElement(t)?[t,...nodes(t.props.children)]:[]}
function render(){cursor=0;effects=[];let t=output.default();effects.forEach(f=>f());return t}
function get(t,id){return nodes(t).find(n=>n.props.testID===id)?.props}
async function main(){
 render();let t=render();assert.equal(get(t,'new-bin-sheet').visible,true);assert.equal(get(t,'bin-code-input').value,'SEC1-L1-B1');assert.equal(calls.length,0);assert.equal(params.create,'1','Deep-link intent stays until the form is dismissed')
 await get(t,'bin-create-button').onPress();assert.equal(calls[0].url,'/bins');assert.equal(calls[0].body.warehouse_id,'NSW');assert.equal(calls[0].body.code,'SEC1-L1-B1');assert.equal(get(render(),'new-bin-sheet').visible,false)
 calls=[];t=render();await get(t,'bin-create-button').onPress();assert.equal(calls.length,0)
 get(t,'bins-add-location').onPress();assert.equal(get(render(),'new-bin-sheet').visible,true)
 state=[];user={role:'maintenance_manager',warehouse_id:'QLD'};params={create:'1'};render();t=render();assert.equal(get(t,'bins-add-location'),undefined);assert.equal(get(t,'new-bin-sheet').visible,false)
 state=[];user={role:'manager',warehouse_id:'QLD'};params={wh:'NSW',create:'1',code:'CUSTOM'};render();t=render();assert.equal(get(t,'bins-add-location'),undefined);assert.equal(get(t,'new-bin-sheet').visible,false)
 console.log('Bin deep-link, role, validation and submission checks passed')
}
main().catch(e=>{console.error(e);process.exitCode=1})
