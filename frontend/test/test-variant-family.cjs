const assert=require('node:assert/strict')
const React=require('react')
const {source}=require('./support/source.cjs')
let state=[],cursor=0,posted,navigation
const ui=new Proxy({}, {get:(_,key)=>key==='useToast'?()=>()=>{}:key})
const {VariantFamily}=source('src/feature/product/component/variant-family.tsx',{
 react:{useState(initial){const i=cursor++;if(!(i in state))state[i]=initial;return[state[i],value=>state[i]=value]}},
 'react-native':{View:'View'},
 '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:async()=>{}})},
 'expo-router':{useRouter:()=>({push:value=>navigation=value})},
 'component/ui':ui,
 'design/theme':{spacing:{}},
 'lib/api':{api:async(url,options)=>{posted={url,body:options.body};return {ok:true}}},
 'lib/hook':{useApi:()=>({data:[{id:'hq',sku:'M443',name:'HQ PVC Splits 1m',unit:'ea'},{id:'wrong-unit',sku:'METRE',unit:'m'},{id:'other-family',sku:'GROUPED',unit:'ea',variant_group_id:'elsewhere'}]})},
 'route/path':{PATH:{STOCK_EDIT:'/stock-edit'}},
})
const product={id:'pq',name:'PVC Splits 1m — PQ',unit:'ea',variant_group_id:'splits',variant_group_name:'PVC Splits 1m',variant_option:'Size',variant_value:'PQ',variants:[{id:'nq',sku:'NQ-SKU',variant_value:'NQ'},{id:'pq',sku:'M442',variant_value:'PQ'}]}
function nodes(node){return Array.isArray(node)?node.flatMap(nodes):React.isValidElement(node)?[node,...nodes(node.props.children)]:[]}
function render(){cursor=0;return nodes(VariantFamily({product,warehouse:'QLD'}))}
function find(id){const item=render().find(n=>n.props.testID===id);assert(item,'Missing '+id);return item.props}
;(async()=>{
 find('family-add-new').onPress()
 assert.equal(navigation.params.id,'pq')
 assert.equal(navigation.params.variant,'1')
 find('family-link-existing').onPress()
 find('family-product-search').onChangeText('HQ')
 assert(!render().some(n=>n.props.testID==='family-select-METRE'))
 assert(!render().some(n=>n.props.testID==='family-select-GROUPED'))
 find('family-select-M443').onPress()
 find('family-option-value').onChangeText('NQ')
 assert.equal(find('family-confirm-link').disabled,true,'An existing sibling value cannot be reused')
 find('family-option-value').onChangeText('HQ')
 await find('family-confirm-link').onPress()
 assert.equal(posted.url,'/products/pq/variant-link')
 assert.equal(posted.body.group_name,'PVC Splits 1m')
 assert.equal(posted.body.product_value,'PQ')
 assert.equal(posted.body.other_value,'HQ')
 assert.equal(posted.body.other_product_id,'hq')
 assert.equal(posted.body.option,'Size')
 assert.equal(posted.body.confirm,true)
 assert(!('sku' in posted.body),'Linking must not create or rename a SKU')
 assert(!('quantity' in posted.body),'Linking must not rewrite stock')
 console.log('Family actions add HQ as a sibling, filter incompatible products and preserve existing SKU/stock identity.')
})().catch(error=>{console.error(error);process.exitCode=1})
