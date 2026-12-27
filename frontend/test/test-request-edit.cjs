const assert = require('node:assert/strict')
const React = require('react')
const { source } = require('./support/source.cjs')
let hooks=[], cursor=0, effects=[], calls=[], route, fail=true
let request={id:'req',number:'SR-1',type:'take',warehouse_id:'QLD',status:'pending',revision:0,submitted_by_id:'u',driller_name:'Person',rig_id:'r',rig_number:'R01',assignment_type:'rig',department:null,request_date:'2026-12-27',notes:'Old note',items:[{product_id:'p',bin_id:'b',bin_code:'SEC4-L1-B06',name:'PVC',sku:'PVC1',unit:'ea',qty:2}],availability:[{product_id:'p',bin_id:'b',available_quantity:10}]}
const {default:Screen}=source('app/request/new.tsx',{
 react:{useState(initial){const i=cursor++;if(!(i in hooks))hooks[i]=typeof initial==='function'?initial():initial;return[hooks[i],value=>hooks[i]=typeof value==='function'?value(hooks[i]):value]},useRef(initial){const i=cursor++;if(!(i in hooks))hooks[i]={current:initial};return hooks[i]},useMemo:fn=>fn(),useEffect:fn=>effects.push(fn)},
 'react-native':{View:'View',Pressable:'Pressable'},
 'expo-router':{useLocalSearchParams:()=>({edit_id:'req'}),useRouter:()=>({replace:value=>route=value})},
 'react-native-safe-area-context':{useSafeAreaInsets:()=>({bottom:0})},
 'react-native-keyboard-controller':{KeyboardAwareScrollView:'ScrollView',KeyboardStickyView:'Sticky'},
 '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:()=>{}})},
 'state/auth':{useAuth:()=>({user:{id:'u',name:'Person',role:'admin'}}),isStaff:()=>true,isRegionalManager:()=>false,canReviewRequest:()=>true},
 'lib/api':{uid:()=>`ref-${Math.random()}`,api:async(path,options)=>{calls.push({path,...options});if(path.endsWith('/preview'))return{preview_hash:'reviewed-hash',effects:[{product_id:'p',bin_id:'b',name:'PVC',bin_code:'SEC4-L1-B06',unit:'ea',before:8,delta:-3,after:5}]};if(fail){fail=false;throw Error('Retry edit')}return{...request,revision:1}}},
 'lib/hook':{useApi:path=>({data:path==='/inventory-mode'?{provider:'internal'}:path==='/requests/req'?request:path?.startsWith('/request-options')?{rigs:[{id:'r',number:'R01',warehouse_id:'QLD'}],departments:['Maintenance'],can_choose_department:true}:[],isLoading:false,isError:false})},
 'lib/feature':{useFeatures:()=>({enabled:()=>false})},
 'component/ui':new Proxy({},{get:(_,name)=>name==='useToast'?()=>()=>{}:name}),
 'component/date-field':{DateField:'Field'},'component/suggest':{CommonItems:'CommonItems',DidYouMean:'DidYouMean'},
 'feature/request/component/request-total':{RequestTotal:'RequestTotal'},
 'feature/request/component/selected-product-list':{SelectedProductList:'SelectedProductList'},
 'feature/request/component/rig-picker':{RigPicker:'RigPicker'},
 'design/theme':{makeStyles:()=>()=>({}),useTheme:()=>({colors:{}}),spacing:{},radius:{}},
})
const nodes=tree=>Array.isArray(tree)?tree.flatMap(nodes):React.isValidElement(tree)?[tree,...nodes(tree.props.children)]:[]
function render(){cursor=0;effects=[];const tree=nodes(Screen());effects.forEach(fn=>fn());return tree}
const byId=(tree,id)=>tree.find(node=>node.props.testID===id)?.props
;(async()=>{
 render();let tree=render()
 assert.equal(byId(tree,'request-type-return').disabled,true)
 assert.equal(byId(tree,'request-submit-button').disabled,true)
 const selected=tree.find(node=>node.type==='SelectedProductList').props
 assert.equal(selected.lines[0].qty,2);assert.equal(selected.lines[0].avail,10)
 selected.onChange([{...selected.lines[0],qty:4}]);tree=render()
 byId(tree,'request-edit-reason').onChangeText('Correct the requested quantity');tree=render()
 assert.equal(byId(tree,'request-submit-button').disabled,false)
 await byId(tree,'request-submit-button').onPress();assert.equal(calls.length,0)
 tree=render();request={...request,revision:8,notes:'Someone else edited this request'};tree=render()
 await byId(tree,'request-edit-confirm').onPress();tree=render();await byId(tree,'request-edit-confirm').onPress()
 assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1])
 assert.equal(calls[0].method,'PATCH');assert.equal(calls[0].path,'/requests/req')
 assert.equal(calls[0].body.expected_revision,0,'Background refresh cannot upgrade a stale edit version')
 assert.equal(calls[0].body.items[0].qty,4);assert.equal(calls[0].body.notes,'Old note')
 assert.equal(calls[0].body.reason,'Correct the requested quantity');assert.equal(calls[0].body.confirm,true)
 assert.equal(route.params.id,'req')
 hooks=[];calls=[];request={...request,status:'approved',revision:1}
 render();tree=render()
 const approvedLines=tree.find(node=>node.type==='SelectedProductList').props
 approvedLines.onChange([{...approvedLines.lines[0],qty:5}]);tree=render()
 byId(tree,'request-edit-reason').onChangeText('Correct approved quantity');tree=render()
 await byId(tree,'request-submit-button').onPress();tree=render()
 assert.equal(calls.length,1);assert.ok(calls[0].path.endsWith('/adjustment/preview'))
 await byId(tree,'request-edit-confirm').onPress()
 assert.equal(calls[1].method,'PATCH');assert.equal(calls[1].body.preview_hash,'reviewed-hash')
 assert.equal(calls[1].body.expected_revision,1)
 console.log('Request editing preloads balances, locks identity, reviews before saving and preserves original version/retry identity.')
})().catch(error=>{console.error(error);process.exitCode=1})

const { SelectedProductList } = source('src/feature/request/component/selected-product-list.tsx', {
 'react-native':{View:'View'},
 'component/ui':new Proxy({},{get:(_,name)=>name}),
 'design/theme':{spacing:{},useTheme:()=>({colors:{}})},
 'feature/request/component/return-bin':{ReturnBin:'ReturnBin'},
 'feature/request/component/request-total':{RequestTotal:'RequestTotal'},
})
const line={product_id:'p',bin_id:'b',name:'PVC',sku:'PVC1',unit:'ea',bin_code:'BIN',qty:9,avail:2}
const warning=tree=>nodes(tree).some(node=>Array.isArray(node.props.children)&&node.props.children.includes('Short by '))
assert.equal(warning(SelectedProductList({lines:[line],warehouse:'QLD',type:'take',approvedLines:[{...line,qty:8}],onChange(){}})),false,'An approved take needs only its additional quantity')
assert.equal(warning(SelectedProductList({lines:[{...line,qty:11}],warehouse:'QLD',type:'take',approvedLines:[{...line,qty:8}],onChange(){}})),true)
