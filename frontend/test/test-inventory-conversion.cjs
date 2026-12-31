const assert=require('node:assert/strict'),React=require('react')
const {source}=require('./support/source.cjs')
let state=[],cursor=0,role='admin',calls=[],lost=false,closed=0
const targets=[1,2,3].map(n=>({id:'e'+n,kind:'equipment',code:'PUMP-'+n,name:'Pump'}))
const component=source('src/feature/conversion/component/inventory-conversion.tsx',{
 'component/generated-code-field':{GeneratedCodeField:'GeneratedCodeField'},
 react:{useState(initial){const i=cursor++;if(!(i in state))state[i]=initial;return[state[i],value=>state[i]=typeof value==='function'?value(state[i]):value]}},
 'react-native':{View:'View'},'expo-router':{useRouter:()=>({push(){},replace(){}})},'@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:async()=>{}})},
 'component/ui':new Proxy({},{get:(_,key)=>key==='useToast'?()=>()=>{}:key}),
 'state/auth':{useAuth:()=>({user:{role}})},'config/warehouse':{warehouseOptions:[{value:'QLD',label:'QLD'}]},
 'feature/request/component/rig-picker':{RigPicker:'RigPicker'},
 'lib/hook':{useApi:url=>({data:url?.startsWith('/bins')?[{id:'b',code:'SEC1-L1-B01'}]:url==='/equipment-option'?{type:['Plant and equipment']}:[]})},
 'lib/api':{uid:()=> 'stable-conversion-reference',api:async(url,options)=>{
  calls.push({url,...options})
  if(url.endsWith('/preview'))return{id:'operation',preview_hash:'preview-hash',targets,quantity:options.body.quantity,from:'SEC1-L1-B01',to:'SEC1-L1-B01'}
  if(options?.method==='POST'&&lost)throw Error('Response lost')
  return{targets}
 }},
})
const props={kind:'stock',item:{id:'p',name:'Pump',sku:'P1'},onComplete:()=>closed++}
function render(){cursor=0;return component.InventoryConversion(props)}
function all(tree){if(Array.isArray(tree))return tree.flatMap(all);if(!React.isValidElement(tree))return[];return[tree,...all(typeof tree.type==='function'?tree.type(tree.props):tree.props.children)]}
function find(tree,type,predicate){const node=all(tree).find(node=>node.type===type&&predicate(node.props));assert.ok(node,'Missing '+type);return node.props}
async function prepare(){
 let tree=render();find(tree,'Button',p=>p.title==='Convert to tool / equipment').onPress()
 const picker=find(render(),'ChipRow',p=>p.testIDPrefix==='conversion-target-kind')
 assert.deepEqual(Array.from(picker.options,o=>o.value),['tool','equipment'])
 tree=render();find(tree,'Field',p=>p.label.startsWith('Quantity to convert')).onChangeText('3')
 tree=render();find(tree,'Button',p=>p.title==='SEC1-L1-B01').onPress()
 tree=render();find(tree,'Button',p=>p.title==='SEC1-L1-B01').onPress()
 tree=render();find(tree,'Field',p=>p.testID==='conversion-reason').onChangeText('Track each pump individually')
 tree=render();const review=find(tree,'Button',p=>p.title==='Review conversion');assert.equal(review.disabled,false);await review.onPress()
 return render()
}
;(async()=>{
 role='manager';assert.equal(render(),null);role='admin';state=[]
 let tree=await prepare();assert.equal(calls.filter(c=>c.url==='/inventory-conversion').length,0,'Review must not convert')
 await find(tree,'Button',p=>p.title==='Confirm conversion').onPress()
 const commit=calls.find(c=>c.url==='/inventory-conversion')
 assert.equal(commit.body.quantity,3);assert.equal(commit.body.confirm,true);assert.equal(commit.body.preview_hash,'preview-hash');assert.equal(commit.body.client_ref,'stable-conversion-reference')
 assert.equal(closed,0,'Keep newly created identities visible until the user finishes')
 tree=render();assert.equal(all(tree).filter(n=>n.type==='Button'&&n.props.title?.startsWith('Open PUMP')).length,3)
 find(tree,'Button',p=>p.title==='Done').onPress();assert.equal(closed,1)
 state=[];calls=[];lost=true;tree=await prepare();await find(tree,'Button',p=>p.title==='Confirm conversion').onPress()
 assert.ok(calls.some(c=>c.url==='/inventory-conversion/operation'),'An uncertain commit must check saved history before suggesting another conversion')
 assert.ok(all(render()).some(n=>n.type==='H3'&&n.props.children==='Conversion recorded'))
 assert.equal(component.targetPath({id:'id',kind:'stock',code:'P1'}),'/product/id')
 assert.equal(component.targetPath({id:'id',kind:'tool',code:'TL 1'}),'/tool?code=TL%201')
 console.log('Admin conversion previews precede mutation, each unit has a separate target, stable retries recover lost responses and completed sheets close before navigation.')
})().catch(error=>{console.error(error);process.exitCode=1})
