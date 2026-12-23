const assert=require('node:assert/strict'),React=require('react')
const {source}=require('./support/source.cjs')
let state=[],cursor=0,calls=[]
const {ToolCorrection}=source('src/feature/rig/component/tool-correction.tsx',{
 react:{useState(initial){const i=cursor++;if(!(i in state))state[i]=initial;return[state[i],value=>state[i]=value]}},
 'expo-router':{useRouter:()=>({push(){}})},'expo-crypto':{randomUUID:()=> 'stable-correction'},
 '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:async()=>{}})},
 'lib/api':{api:async(path,options)=>{calls.push({path,...options})}},
 'component/ui':new Proxy({},{get:(_,key)=>key==='useToast'?()=>()=>{}:key})
})
const item={tool_id:'t',name:'Shovel',code:'T1',unit:'ea',locations:[{bin_id:'',bin_code:'Existing rig balance',rig_quantity:7}]}
const nodes=tree=>Array.isArray(tree)?tree.flatMap(nodes):React.isValidElement(tree)?[tree,...nodes(tree.props.children)]:[]
function render(){cursor=0;return nodes(ToolCorrection({id:'r21',item}))}
const button=(tree,title)=>tree.find(node=>node.props.title===title).props
;(async()=>{
 let tree=render();button(tree,'Edit quantity').onPress();tree=render()
 tree.find(node=>node.props.label==='Correct quantity with this rig').props.onChangeText('2')
 tree.find(node=>node.props.label==='Correction reason').props.onChangeText('Entered seven by mistake')
 tree=render();assert.equal(button(tree,'Review correction').disabled,false);button(tree,'Review correction').onPress()
 assert.equal(calls.length,0)
 tree=render();await button(tree,'Confirm correction').onPress()
 assert.equal(calls[0].body.expected_quantity,7);assert.equal(calls[0].body.quantity,2)
 assert.equal(calls[0].body.note,'Entered seven by mistake');assert.equal(calls[0].body.client_ref,'stable-correction')
 console.log('Rig correction reviews seven to two before saving, retains a reason and stable retry reference.')
})().catch(error=>{console.error(error);process.exitCode=1})
