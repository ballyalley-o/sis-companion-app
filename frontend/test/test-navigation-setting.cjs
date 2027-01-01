const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const ts=require('typescript')
const React=require('react')
let state=[],cursor=0,user={id:'a',role:'admin',name:'Admin',warehouse_id:'QLD'},flags={zoho_purchase_orders:true,stocktake:true,rig_kits:true},revision=2
const calls=[]
const routes={}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/route/path.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:routes})
const options=[{key:'zoho_purchase_orders',label:'Zoho purchase orders'},{key:'stocktake',label:'Stocktake'},{key:'rig_kits',label:'Rig kits'}]
function load(file){
 const output={}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports:output,require:name=>{
  if(name==='component/asset-code')return {AssetSetting:'AssetSetting'}
  if(name==='feature/preset/component/preset-setting')return {PresetSetting:'PresetSetting'}
  if(name==='component/help-link')return {HelpLink:'HelpLink'}
 if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
 if (name === 'react/jsx-runtime')return require(name)
  if(name==='react')return {useState:initial=>{const i=cursor++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],value=>state[i]=typeof value==='function'?value(state[i]):value]}}
  if(name==='react-native')return {Platform:{OS:'web'},View:'View',Pressable:'Pressable',ScrollView:'ScrollView',RefreshControl:'RefreshControl',Switch:'Switch',useWindowDimensions:()=>({width:390})}
  if(name==='expo-router')return {useLocalSearchParams:()=>({}),useRouter:()=>({push(){},replace(){}}),usePathname:()=>'/counts',Redirect:'Redirect'}
  if(name==='@tanstack/react-query')return {useQueryClient:()=>({invalidateQueries:async()=>{}})}
  if(name==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({top:0,bottom:34,right:0,left:0})}
  if(name==='state/auth')return {canReviewRequest:actor=>actor?.role!=='driller',useAuth:()=>({user,ready:true}),roleLabel:()=>'',isRegionalManager:u=>u?.role==='manager',isStaff:u=>u?.role!=='driller'}
  if(name==='lib/feature')return {FEATURE_OPTION:options,useFeatures:()=>({data:{revision,flags},enabled:key=>flags[key],refetch(){}})}
  if(name==='lib/api')return {api:async(url,options)=>{calls.push({url,...options});revision++;flags={...options.body.flags};return{revision,flags}}}
  if(name==='lib/hook')return {fmtDate:v=>v,useApi:url=>({data:url==='/inventory-mode'?{provider:'internal'}:undefined})}
  if(name==='component/ui')return new Proxy({}, {get:(_,key)=>key==='useToast'?()=>()=>{}:key})
  if(name==='component/appearance-shortcut')return {AppearanceShortcut:'AppearanceShortcut'}
  if(name==='component/tab-strip')return {TabStrip:'TabStrip'}
  if(name==='component/asset-code')return {AssetSetting:'AssetSetting'}
  if(name==='feature/preset/component/preset-setting')return {PresetSetting:'PresetSetting'}
  if(name==='component/appearance-setting')return {AppearanceSetting:'AppearanceSetting'}
  if(name==='component/version-info')return {VersionInfo:'VersionInfo'}
  if(name==='config/global.config')return {GLOBAL:{}}
  if(name==='config/navigation')return {usesNativeTab:false}
  if(name==='route/path')return routes
  if(name==='design/theme')return {fonts:{},radius:{},spacing:{sm:8,md:12,lg:16,xl:24},makeStyles:()=>()=>({}),useTheme:()=>({colors:{}})}
  if(name==='feature/directory/component/department-setting')return {DepartmentSetting:'DepartmentSetting'}
  if(name==='feature/equipment/component/equipment-choice')return {EquipmentChoice:'EquipmentChoice'}
  if(name==='component/backup-panel')return {BackupPanel:'BackupPanel'}
  if(name==='component/catalogue-archive')return {CatalogueArchive:'CatalogueArchive'}
  throw Error(name)
 }})
 return output
}
function nodes(tree){if(Array.isArray(tree))return tree.flatMap(nodes);return React.isValidElement(tree)?[tree,...nodes(tree.props.children)]:[]}
function render(component){cursor=0;return component()}
function byID(tree,id){return nodes(tree).find(n=>n.props.testID===id)?.props}
const more=load('app/(tab)/more.tsx').default
const home=load('app/(tab)/index.tsx').default
const settings=load('app/setting.tsx').default
const gate=load('src/component/feature-gate.tsx').FeatureGate
async function main(){
 let tree=render(more)
 const ids=nodes(tree).filter(n=>n.type==='Pressable').map(n=>n.props.testID).filter(id=>id?.startsWith('more-')&&id!=='more-screen')
 assert.deepEqual(ids.slice(0,4),['more-notifications','more-account','more-rig-account','more-users'])
 assert.ok(byID(tree,'more-settings'))
 assert.ok(!nodes(tree).some(n=>n.type==='AppearanceSetting'),'Appearance belongs only in Settings')
 flags={zoho_purchase_orders:false,stocktake:false,rig_kits:false}
 tree=render(more)
 for(const id of ['purchase-order','counts','kits'])assert.ok(!byID(tree,'more-'+id))
 const child=React.createElement('ProtectedContent')
 assert.notEqual(gate({feature:'stocktake',children:child}),child,'Disabled deep links must not mount protected content')
 state=[];tree=render(home)
 const quick=nodes(tree).filter(n=>n.props.testID?.startsWith('quick-')).map(n=>n.props.testID)
 for(const id of ['purchase-orders','counts','rig-account','history','warehouse-map'])assert.ok(!quick.includes('quick-'+id))
 assert.ok(quick.includes('quick-new-stock-request'))
 state=[];flags={zoho_purchase_orders:true,stocktake:true,rig_kits:true}
 tree=render(settings)
 assert.ok(nodes(tree).some(n=>n.type==='AppearanceSetting'))
 assert.ok(!byID(tree,'feature-zoho_purchase_orders'),'Only the selected Settings section should be shown')
 nodes(tree).find(n=>n.type==='TabStrip').props.onChange('backup')
 assert.ok(nodes(render(settings)).some(n=>n.type==='BackupPanel'))
 nodes(tree).find(n=>n.type==='TabStrip').props.onChange('feature')
 tree=render(settings)
 byID(tree,'feature-zoho_purchase_orders').onValueChange(false)
 assert.equal(calls.length,0,'Toggles need an explicit Save')
 tree=render(settings)
 await nodes(tree).find(n=>n.props.title==='Save feature settings').props.onPress()
 assert.equal(calls[0].url,'/feature-settings')
 assert.equal(calls[0].body.expected_revision,2)
 assert.equal(calls[0].body.flags.zoho_purchase_orders,false)
 assert.equal(calls[0].body.flags.stocktake,true)
 state=[];user={role:'administrator_2'};tree=render(settings)
 assert.ok(!nodes(tree).some(n=>n.type==='Switch'),'Administrator 2 must not manage app features')
 tree=render(more)
 assert.ok(!byID(tree,'more-users'))
 state=[];user={role:'driller'};tree=render(more)
 assert.ok(byID(tree,'more-account')&&byID(tree,'more-rig-account')&&byID(tree,'more-settings'))
 assert.ok(!byID(tree,'more-users')&&!byID(tree,'more-counts'))
 user=null
 assert.equal(gate({feature:'stocktake',children:child}).type,'Redirect')
 console.log('More priority/grouping, Home shortcuts, Settings-only appearance, admin switches, disabled deep links and role boundaries passed.')
}
main().catch(e=>{console.error(e);process.exitCode=1})
