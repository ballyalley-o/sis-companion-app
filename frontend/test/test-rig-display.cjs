const assert=require('node:assert/strict')
const React=require('react')
const {source}=require('./support/source.cjs')
const {rigLabel,requestRigLabel,ownerLabel,rigOptionLabel}=source('src/feature/rig/model/label.ts')
for (const number of ['10','RIG-10','R10','LGN010','RIG 010']) {
 assert.equal(rigLabel({number,legion_id:'LGN010'}),'RIG-10')
 assert.equal(requestRigLabel({number,legion_id:'LGN010'}),'Rig no.: 10')
}
assert.equal(rigLabel('R01'),'RIG-01')
for(const [input,expected] of [['1','R01'],['RIG-08','R08'],['LGN009','R09'],['21','R21']])assert.equal(rigOptionLabel(input),expected)
assert.equal(ownerLabel('LGN021','rig'),'RIG-21')
assert.equal(ownerLabel('QLD Workshop','group'),'QLD Workshop')
const rig={number:'10',legion_id:'LGN010'}
requestRigLabel(rig)
assert.equal(rig.number,'10','Presentation must not rename stored rigs')
let navigated
const ui=new Proxy({}, {get:(_,key)=>key})
const {AllocatedEquipment}=source('src/feature/rig/component/allocated-equipment.tsx',{
 react:{useState:initial=>[initial,()=>{}]},
 'feature/equipment/component/quick-signout':{QuickSignOut:'QuickSignOut'},
 'feature/equipment/component/record-table':{RecordTable:'RecordTable'},
 'react-native':{View:'View',useWindowDimensions:()=>({width:390})},
 'expo-router':{useRouter:()=>({push:value=>navigated=value})},
 'component/ui':ui,
 'design/theme':{spacing:{}},
 'route/path':{PATH:{EQUIPMENT_DETAIL:'/equipment/[id]'}},
})
function nodes(node){return Array.isArray(node)?node.flatMap(nodes):React.isValidElement(node)?[node,...nodes(node.props.children)]:[]}
const tree=nodes(AllocatedEquipment({assets:[{id:'vehicle',code:'LGN157',name:'Allocated ute',serial_number:'VIN-57',allocation:{tenure:'permanent'}}]}))
assert(tree.some(n=>n.props.testID==='rig-allocated-vehicle'),'An allocated vehicle appears without a loan')
tree.find(n=>n.props.title==='View equipment').props.onPress()
assert.equal(navigated.params.id,'vehicle')
console.log('Readable rig labels, preserved IDs and allocated vehicle visibility without a loan passed.')
