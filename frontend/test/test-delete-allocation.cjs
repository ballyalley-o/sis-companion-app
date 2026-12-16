const assert=require('node:assert/strict')
const React=require('react')
const {source}=require('./support/source.cjs')
function harness(file,props,role='admin'){
 let state=[],cursor=0,calls=[],closed=0
 const ui=new Proxy({},{get:(_,key)=>key==='useToast'?()=>()=>{}:key})
 const component=source(file,{
  react:{useState(initial){const index=cursor++;if(!(index in state))state[index]=typeof initial==='function'?initial():initial;return[state[index],value=>{state[index]=typeof value==='function'?value(state[index]):value}]}},
  'state/auth':{useAuth:()=>({user:{role}})},
  '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:async()=>{}})},
  'lib/api':{uid:()=> 'same-archive-reference',api:async(url,options)=>{calls.push({url,...options});return {ok:true}}},
  'component/ui':ui,
 })
 const render=()=>{cursor=0;return (component.DeleteCatalogue||component.ArchiveEmptyAllocation)({...props,onClose:()=>closed++,onDeleted:()=>closed++})}
 function nodes(tree){return Array.isArray(tree)?tree.flatMap(nodes):React.isValidElement(tree)?[tree,...nodes(tree.props.children)]:[]}
 const get=id=>{const node=nodes(render()).find(node=>node.props.testID===id);assert(node,'Missing '+id);return node.props}
 return {render,get,calls,get closed(){return closed}}
}
;(async()=>{
 for(const role of ['manager','administrator_2','general_manager','driller'])assert.equal(harness('src/component/delete-catalogue.tsx',{kind:'product',id:'p',name:'Product'},role).render(),null)
 const deletion=harness('src/component/delete-catalogue.tsx',{kind:'product',id:'p',name:'Product'})
 deletion.get('delete-product-open').onPress()
 assert.equal(deletion.calls.length,0,'Opening confirmation must not delete anything')
 assert.equal(deletion.get('delete-product-confirmation').visible,true)
 await deletion.get('delete-product-confirm').onPress()
 assert.equal(deletion.calls[0].url,'/products/p')
 assert.equal(deletion.calls[0].body.confirm,true)
 const props={allocation:{product_id:'p',bin_id:'source-bin',bin_code:'SEC1-L1-B01',warehouse_id:'QLD'}}
 const keep=harness('src/feature/product/component/archive-empty-allocation.tsx',props)
 keep.get('archive-allocation-keep').onPress()
 assert.equal(keep.closed,1);assert.equal(keep.calls.length,0)
 const archive=harness('src/feature/product/component/archive-empty-allocation.tsx',props)
 archive.get('archive-allocation-reason').onChangeText('')
 assert.equal(archive.get('archive-allocation-confirm').disabled,true)
 archive.get('archive-allocation-reason').onChangeText('Moved all stock to Yard')
 archive.get('archive-allocation-confirm').onPress()
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(archive.calls[0].url,'/products/p/stock')
 assert.equal(archive.calls[0].body.expected_quantity,0)
 assert.equal(archive.calls[0].body.bin_id,'source-bin')
 assert.equal(archive.calls[0].body.reason,'Moved all stock to Yard')
 assert(!archive.calls.some(call=>call.url.startsWith('/bins')))
 console.log('Admin-only confirmed product deletion; keeping an empty allocation does nothing, and archiving targets only the zero product allocation with a reason.')
})().catch(error=>{console.error(error);process.exitCode=1})
