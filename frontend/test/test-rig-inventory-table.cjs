const assert=require('node:assert/strict'),React=require('react')
const {source}=require('./support/source.cjs')
let state=[],cursor=0,width=1440,staff=true,navigation
const assets=[{id:'a10',code:'KIT10',name:'Kit 10',serial_number:'SER10',allocation:{tenure:'permanent'}},{id:'a2',code:'KIT2',name:'Kit 2',serial_number:'SER2',allocation:{tenure:'temporary',until:'2027-01-01'}}]
const products=[{product_id:'p10',name:'PVC 10',sku:'P10',unit:'m',quantity:10,locations:[{source:'existing',bin_id:'',bin_code:'Existing rig balance',quantity:10}]},{product_id:'p2',name:'PVC 2',sku:'P2',unit:'ea',quantity:2,locations:[{source:'warehouse',bin_id:'b',bin_code:'SEC4-L1-B06',quantity:2}]}]
const mocks={'feature/equipment/component/quick-signout':{QuickSignOut:'QuickSignOut'},react:{useState(initial){const i=cursor++;if(!(i in state))state[i]=initial;return[state[i],value=>state[i]=typeof value==='function'?value(state[i]):value]}},'react-native':{View:'View',useWindowDimensions:()=>({width})},'feature/equipment/component/record-table':{RecordTable:'RecordTable'},'expo-router':{useRouter:()=>({push:value=>navigation=value})},'route/path':{PATH:{EQUIPMENT_DETAIL:'/equipment/[id]'}},'design/theme':{spacing:{}},'expo-crypto':{randomUUID:()=> 'fixed-ref'},'@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:async()=>{}})},'lib/api':{api:async()=>({ok:true})},'state/auth':{useAuth:()=>({user:{role:staff?'admin':'driller'}}),isStaff:()=>staff},'lib/hook':{fmtDate:value=>value,useApi:()=>({data:{items:products,history:[]}})},'component/ui':new Proxy({},{get:(_,key)=>key==='useToast'?()=>()=>{}:key})}
function nodes(tree){return Array.isArray(tree)?tree.flatMap(nodes):React.isValidElement(tree)?[tree,...nodes(tree.props.children)]:[]}
function render(component,props){cursor=0;return nodes(component(props))}
function table(tree){return tree.find(node=>node.type==='RecordTable').props}
const {AllocatedEquipment}=source('src/feature/rig/component/allocated-equipment.tsx',mocks)
let tree=render(AllocatedEquipment,{assets}),view=table(tree)
assert.deepEqual(Array.from(view.rows,row=>row.id),['a2','a10'])
view.onSort({key:'code',direction:'desc'});view=table(render(AllocatedEquipment,{assets}));assert.equal(view.rows[0].id,'a10')
assert.equal(view.columns.find(col=>col.label==='Serial no.').render(assets[0]).props.children,'SER10')
const actions=nodes(view.columns.find(col=>col.label==='Action').render(assets[1]))
assert.ok(actions.some(n=>n.type==='QuickSignOut'&&n.props.asset===assets[1]))
actions.find(n=>n.type==='IconButton').props.onPress();assert.equal(navigation.params.id,'a2')
tree.find(node=>node.props.label==='Find allocated equipment').props.onChangeText('SER10');assert.equal(table(render(AllocatedEquipment,{assets})).rows.length,1)
state=[]
const {RigConsumable}=source('src/feature/rig/component/rig-consumable.tsx',mocks)
tree=render(RigConsumable,{id:'r',warehouse:'QLD'});view=table(tree);assert.equal(view.rows[0].product_id,'p2')
const controls = nodes(view.columns.find(col => col.label === 'Action').render(products[0])).filter(node => node.type === 'IconButton')
assert.deepEqual(controls.map(node => node.props.label), ['Record use', 'Return to warehouse', 'Edit balance', 'Remove from rig'])
assert.ok(controls.every(node => node.props.compact))
view.onSort({key:'quantity',direction:'desc'});assert.equal(table(render(RigConsumable,{id:'r',warehouse:'QLD'})).rows[0].quantity,10)
tree.find(node=>node.props.testID==='rig-consumable-filter').props.onChangeText('SEC4-L1');assert.equal(table(render(RigConsumable,{id:'r',warehouse:'QLD'})).rows[0].product_id,'p2')
state=[];staff=false;assert.equal(table(render(RigConsumable,{id:'r',warehouse:'QLD'})).columns.some(col=>col.label==='Action'),false)
state=[];staff=true;width=390;tree=render(RigConsumable,{id:'r',warehouse:'QLD'});assert.equal(tree.some(node=>node.type==='RecordTable'),false);assert.ok(tree.some(node=>node.props.testID==='rig-consumable-use-p2'))
state=[];width=1440
const {EquipmentLoanTable}=source('src/feature/rig/component/equipment-loan-table.tsx',mocks)
const loans=[{id:'l1',equipment_id:'a2',equipment_code:'KIT2',equipment_name:'Kit 2',driller_name:'Holder',status:'out',checkout_at:'2025-01-01',due_at:'2000-01-01'},{id:'l2',equipment_id:'a10',equipment_code:'KIT10',equipment_name:'Kit 10',driller_name:'Other',status:'returned',checkout_at:'2026-01-01',return_at:'2026-01-02'}]
view=table(render(EquipmentLoanTable,{loans}));assert.equal(view.rows[0].id,'l2');assert.equal(view.columns.find(col=>col.label==='Status').render(loans[0]).props.status,'overdue')
view.columns.find(col=>col.label==='Action').render(loans[0]).props.onPress();assert.equal(navigation.params.id,'a2')
assert.deepEqual(assets.map(row=>row.id),['a10','a2'])
console.log('Rig equipment/consumable tables: sorting, serial/location search, overdue display, permissions and mobile actions passed.')

state = []
const custodyProps = {
  assets,
  loans: [
    { id: "l1", equipment_id: "a10", status: "out" },
    { id: "l2", equipment_id: "a2", status: "returned" },
  ],
}
const summary = render(AllocatedEquipment, custodyProps)
const pending = summary.find(node => node.props.title === "Not signed out · 1")
assert.ok(pending)
pending.props.onPress()
assert.deepEqual(Array.from(table(render(AllocatedEquipment, custodyProps)).rows, row => row.id), ["a2"])

const { nextDue } = source("src/feature/equipment/model/record.ts")
const dates = { registration_expiry: "2027-03-11", next_service_date: "2027-02-01" }
assert.equal(nextDue(dates), "Service · 2027-02-01")
assert.equal(nextDue({ ...dates, track_service: false }), "Rego · 2027-03-11")
assert.equal(nextDue({}), "—")
