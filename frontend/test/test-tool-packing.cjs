const assert=require('node:assert/strict')
const React=require('react')
const {source}=require('./support/source.cjs')
let state=[],cursor=0,calls=[],fail=false,staff=true
const item={tool_id:'t',name:'Generator',code:'PK-SNC-050',unit:'ea',kind:'equipment',category:'Power tool',quantity_recorded:false,warehouse_quantity:0,available_quantity:0,rig_quantity:0,all_rig_quantity:0,total_quantity:0,locations:[]}
const hooks={useState(initial){const i=cursor++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],value=>state[i]=typeof value==='function'?value(state[i]):value]}}
const ui=new Proxy({},{get:(_,name)=>name==='useToast'?()=>()=>{}:name})
const {RigToolInventory}=source('src/feature/rig/component/rig-tool-inventory.tsx',{
 "expo-router":{useRouter:()=>({push(){}})},
 react:hooks,'expo-crypto':{randomUUID:()=>`review-reference-${calls.length}`},
 'feature/equipment/component/record-table':{RecordTable:'RecordTable'},
 'react-native':{View:'View',useWindowDimensions:()=>({width:390})},
 '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:async()=>{}})},
 'lib/hook':{fmtDate:v=>v,useApi:path=>({data:!path?undefined:path.startsWith('/bins')?[{id:'b',code:'YARD'}]:{warehouse_id:'QLD',items:[item],history:[]}})},
 'lib/api':{api:async(path,options)=>{calls.push({path,...options});if(fail){fail=false;throw Error('Interrupted response')}return{ok:true}}},
 'state/auth':{useAuth:()=>({user:{role:staff?'admin':'driller'}}),isStaff:()=>staff},'component/ui':ui
})
function nodes(tree){return Array.isArray(tree)?tree.flatMap(nodes):React.isValidElement(tree)?[tree,...nodes(tree.props.children)]:[]}
function render(){cursor=0;return nodes(RigToolInventory({id:'r21'}))}
const id=(tree,value)=>tree.find(node=>node.props.testID===value)?.props
const title=(tree,value)=>tree.find(node=>node.props.title===value)?.props
;(async()=>{
 let tree=render();id(tree,'rig-tool-add').onPress();tree=render()
 tree.find(node=>node.props.testIDPrefix==='rig-tool-add-source').props.onChange('allocate');tree=render();assert.equal(id(tree,'rig-tool-add-select-t').disabled,true)
 tree.find(node=>node.props.testIDPrefix==='rig-tool-add-source').props.onChange('existing');tree=render();id(tree,'rig-tool-add-search').onChangeText('Generator');tree=render();assert.equal(id(tree,'rig-tool-add-select-t').disabled,false);id(tree,'rig-tool-add-select-t').onPress();tree=render()
 assert.equal(title(tree,'Review movement').disabled,true)
 id(tree,'tool-movement-quantity').onChangeText('3');id(tree,'tool-movement-note').onChangeText('Physically counted with rig');tree=render();title(tree,'Review movement').onPress();assert.equal(calls.length,0);tree=render();fail=true;await title(tree,'Confirm movement').onPress();tree=render();await title(tree,'Confirm movement').onPress()
 assert.deepEqual(calls[0],calls[1]);assert.equal(calls[0].body.source,'existing');assert.equal(calls[0].body.bin_id,'');assert.equal(calls[0].body.quantity,3)
 item.rig_quantity=3;item.locations=[{source:'existing',bin_id:'',bin_code:'Existing rig balance',rig_quantity:3,available_quantity:0,active:true}]
 tree=render();title(tree,'Return').onPress();tree=render();id(tree,'tool-source-0').onPress();tree=render();assert.equal(title(tree,'Review movement').disabled,true);title(tree,'YARD').onPress();id(tree,'tool-movement-quantity').onChangeText('2');id(tree,'tool-movement-note').onChangeText('Returned complete');tree=render();title(tree,'Review movement').onPress();tree=render();await title(tree,'Confirm movement').onPress()
 assert.equal(calls[2].body.action,'return');assert.equal(calls[2].body.source,'existing');assert.equal(calls[2].body.bin_id,'b');assert.ok(calls.every(call=>call.path.includes('/tools/movement')))
 item.rig_quantity=1;item.available_quantity=4;item.locations=[{source:'warehouse',bin_id:'warehouse-bin',bin_code:'SEC1-L1-B01',rig_quantity:0,available_quantity:4,active:true}]
 tree=render();id(tree,'rig-tool-add').onPress();tree=render();tree.find(node=>node.props.testIDPrefix==='rig-tool-add-source').props.onChange('allocate');tree=render();id(tree,'rig-tool-add-select-t').onPress();tree=render()
 id(tree,'tool-movement-quantity').onChangeText('0');id(tree,'tool-movement-note').onChangeText('Physical warehouse handover');tree=render();assert.equal(title(tree,'Review movement').disabled,true)
 id(tree,'tool-movement-quantity').onChangeText('2');tree=render();title(tree,'Review movement').onPress();assert.equal(calls.length,3);tree=render();await title(tree,'Confirm movement').onPress()
 assert.equal(calls[3].body.source,'warehouse');assert.equal(calls[3].body.bin_id,'warehouse-bin');assert.equal(calls[3].body.quantity,2)
 staff=false;tree=render();assert.equal(id(tree,'rig-tool-add'),undefined);assert.equal(id(tree,'tool-existing-t'),undefined)
 console.log('Direct rig Add tool selects existing/warehouse quantities, blocks shortages/zero values and read-only edits. Equipment-type quantities already with a rig require review, retain retry identity and return to a selected bin without product-stock calls.')
})().catch(error=>{console.error(error);process.exitCode=1})
