const assert = require('node:assert/strict')
const React = require('react')
const {source} = require('./support/source.cjs')
let pending={},writes=[],admin=true,changes=[]
const store = source('src/lib/reason-suggestion.ts',{'util/storage':{storage:{getItem:(key)=>new Promise(resolve=>pending[key]=resolve),setItem:async(key,value)=>{writes.push({key,value})}}}})
const {ReasonSuggestion} = source('src/component/reason-suggestion.tsx',{
 react:{useSyncExternalStore:(_,snapshot)=>snapshot()},'react-native':{View:'View',Text:'Text',Pressable:'Pressable'},'state/auth':{useAuth:()=>({user:{role:admin?'admin':'manager'}})},'design/theme':{useTheme:()=>({colors:{}})},'lib/reason-suggestion':store
})
;(async()=>{
 const loading=store.setReasonAccount('a')
 store.rememberReason({note:'Stock correction'},'a')
 pending.sis_reason_a('[]');await loading
 assert.equal(store.reasonSnapshot()[0].text,'Stock correction','Hydration must preserve a just-saved reason')
 const second=store.setReasonAccount('b')
 store.rememberReason({note:'Secret from old account'},'a')
 assert.equal(store.reasonSnapshot().length,0)
 pending.sis_reason_b(JSON.stringify([{text:'Stocktake',count:4,at:10}]));await second
 store.rememberReason({note:'Checked complete',password:'do not store',description:'private'},'b')
 assert.equal(store.reasonSnapshot().length,2)
 assert.ok(writes.every(row=>!row.value.includes('do not store')&&!row.value.includes('Secret')))
 const stale=store.setReasonAccount('c');await store.setReasonAccount(null);pending.sis_reason_c(JSON.stringify([{text:'Old account',count:1,at:20}]));await stale
 assert.equal(store.reasonSnapshot().length,0,'Late reads cannot restore another account cache')
 assert.equal(store.reasonOptions([]).length,4)
 let response={ok:true,status:200,json:async()=>({ok:true})}
 const {api}=source('src/lib/api.ts',{'config/global.config':{GLOBAL:{BACKEND_URL:''}},'react-native':{Platform:{OS:'web'}},'util/storage':{storage:{}},'lib/reason-suggestion':store},{fetch:async()=>response})
 const signed=store.setReasonAccount('api-admin');pending['sis_reason_api-admin']('[]');await signed
 await api('/tools/preview',{method:'POST',body:{note:'Preview only'}})
 response={ok:false,status:409,json:async()=>({detail:'Stale count'})}
 await assert.rejects(api('/tools/t/count',{method:'POST',body:{note:'Failed change'}}))
 assert.equal(store.reasonSnapshot().length,0)
 response={ok:true,status:200,json:async()=>({ok:true})}
 await api('/tools/t/count',{method:'POST',body:{note:'Successful correction'}})
 assert.equal(store.reasonSnapshot()[0].text,'Successful correction')
 await store.setReasonAccount(null)
 let view=ReasonSuggestion({value:'',onChange:value=>changes.push(value)})
 const chip=view.props.children[0];chip.props.onPress();assert.equal(changes[0],'Stocktake')
 admin=false;assert.equal(ReasonSuggestion({value:'',onChange(){}}),null)
 console.log('Admin-only note chips, safe session switching, successful-entry cache and hydration race checks passed.')
})().catch(error=>{console.error(error);process.exit(1)})
