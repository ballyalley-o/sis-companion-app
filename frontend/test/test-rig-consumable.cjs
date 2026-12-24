const assert = require('node:assert/strict')
const React = require('react')
const {source} = require('./support/source.cjs')
let state=[], cursor=0, calls=[], sequence=0, fail=false
const product={product_id:'p',name:'PVC',sku:'PVC1',unit:'ea',quantity:7,locations:[{source:'warehouse',bin_id:'b',bin_code:'SEC4-L1-B06',quantity:4},{source:'existing',bin_id:'',bin_code:'Existing rig balance',quantity:3}]}
const {RigConsumable}=source('src/feature/rig/component/rig-consumable.tsx',{
 'react':{useState(initial){const i=cursor++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],value=>state[i]=typeof value==='function'?value(state[i]):value]}},
 'feature/equipment/component/record-table':{RecordTable:'RecordTable'},
 'react-native':{View:'View',useWindowDimensions:()=>({width:390})},'expo-crypto':{randomUUID:()=>`consumable-client-${++sequence}`},
 '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:async()=>{}})},
 'lib/api':{api:async(path,options)=>{calls.push({path,...options});if(fail){fail=false;throw Error('Interrupted response')}return{ok:true}}},
 'lib/hook':{fmtDate:v=>v,useApi:path=>({data:!path?undefined:path?.startsWith('/products')?[{id:'p',name:'PVC',sku:'PVC1',unit:'ea'}]:path?.startsWith('/bins')?[{id:'b2',code:'YARD'}]:{items:[product],history:[]}})},
 'state/auth':{useAuth:()=>({user:{role:'admin'}}),isStaff:()=>true},
 'component/ui':new Proxy({},{get:(_,name)=>name==='useToast'?()=>()=>{}:name})
})
function nodes(tree){return Array.isArray(tree)?tree.flatMap(nodes):React.isValidElement(tree)?[tree,...nodes(tree.props.children)]:[]}
function render(){cursor=0;return nodes(RigConsumable({id:'r21',warehouse:'QLD'}))}
const byID=(tree,id)=>tree.find(n=>n.props.testID===id)?.props
;(async()=>{
 let tree=render();byID(tree,'rig-existing-consumable').onPress();tree=render()
 assert.equal(byID(tree,'rig-consumable-review').disabled,true)
 byID(tree,'rig-consumable-search').onChangeText('PVC');tree=render();byID(tree,'rig-consumable-product-p').onPress()
 byID(tree,'rig-consumable-quantity').onChangeText('5');byID(tree,'rig-consumable-note').onChangeText('Already issued, counted on truck');tree=render()
 byID(tree,'rig-consumable-review').onPress();assert.equal(calls.length,0);tree=render();await byID(tree,'rig-consumable-confirm').onPress()
 assert.equal(calls[0].path,'/rig-accounts/r21/consumables/movement');assert.equal(calls[0].body.source,'existing');assert.equal(calls[0].body.bin_id,'');assert.equal(calls[0].body.action,'allocate')
 tree=render();byID(tree,'rig-consumable-use-p').onPress();tree=render();byID(tree,'rig-consumable-quantity').onChangeText('2');byID(tree,'rig-consumable-note').onChangeText('Used during drilling');tree=render();byID(tree,'rig-consumable-review').onPress();tree=render();fail=true;await byID(tree,'rig-consumable-confirm').onPress();tree=render();await byID(tree,'rig-consumable-confirm').onPress()
 assert.equal(calls[1].body.action,'use');assert.equal(calls[1].body.source,'warehouse');assert.deepEqual(calls[1],calls[2])
 tree=render();byID(tree,'rig-consumable-return-p').onPress();tree=render();byID(tree,'rig-consumable-source-1').onPress();tree=render();tree.find(n=>n.props.title==='YARD').props.onPress();byID(tree,'rig-consumable-quantity').onChangeText('1');byID(tree,'rig-consumable-note').onChangeText('Unused material returned');tree=render();byID(tree,'rig-consumable-review').onPress();tree=render();await byID(tree,'rig-consumable-confirm').onPress()
 assert.equal(calls[3].body.action,'return');assert.equal(calls[3].body.source,'existing');assert.equal(calls[3].body.bin_id,'b2')
 tree=render();byID(tree,'rig-consumable-edit-p').onPress();tree=render()
 byID(tree,'rig-consumable-source-1').onPress();tree=render()
 assert.equal(byID(tree,'rig-consumable-quantity').value,'3')
 byID(tree,'rig-consumable-quantity').onChangeText('1');byID(tree,'rig-consumable-note').onChangeText('Count corrected after use');tree=render()
 assert.equal(byID(tree,'rig-consumable-review').disabled,false)
 byID(tree,'rig-consumable-review').onPress();tree=render();await byID(tree,'rig-consumable-confirm').onPress()
 assert.equal(calls[4].path,'/rig-accounts/r21/consumables/correction')
 assert.equal(calls[4].body.expected_quantity,3);assert.equal(calls[4].body.quantity,1)
 assert.equal(calls[4].body.source,'existing');assert.equal(calls[4].body.remove,false)
 tree=render();byID(tree,'rig-consumable-remove-p').onPress();tree=render()
 assert.equal(byID(tree,'rig-consumable-quantity').value,'0');assert.equal(byID(tree,'rig-consumable-quantity').editable,false)
 byID(tree,'rig-consumable-note').onChangeText('Remove incorrect remaining balance');tree=render()
 byID(tree,'rig-consumable-review').onPress();tree=render();await byID(tree,'rig-consumable-confirm').onPress()
 assert.equal(calls[5].body.remove,true);assert.equal(calls[5].body.quantity,0)
 assert.ok(calls.every(c=>!c.path.includes('pickup')))
 console.log('Current rig consumable opening, reviewed use/returns and stable retry references passed; no pickup calls.')
})().catch(e=>{console.error(e);process.exitCode=1})
