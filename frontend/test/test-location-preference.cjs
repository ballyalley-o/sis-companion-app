const assert=require('node:assert/strict')
const {source}=require('./support/source.cjs')
let states=[],cursor=0,remembered=[]
const bins={QLD:[{id:'current',code:'SEC1-L1-B01'},{id:'recent',code:'SEC4-L2-B06'}],NSW:[{id:'nsw',code:'SEC1-L1-B01'}]}
const service={rememberLocation:async(warehouse,bin)=>{remembered.push({warehouse,bin})}}
const {useProductForm:productForm}=source('src/feature/product/hook/use-product-form.ts',{
 react:{useState(initial){const i=cursor++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return [states[i],value=>states[i]=typeof value==='function'?value(states[i]):value]}},
 'expo-router':{useRouter:()=>({push(){},replace(){}})},
 '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:async()=>{}})},
 'state/auth':{useAuth:()=>({user:{id:'u',role:'admin'}}),isRegionalManager:()=>false},
 'component/ui':{useToast:()=>()=>{}},
 'feature/draft/catalogue': {useCatalogueDraft:()=>({})},
 'lib/api':{uid:()=> 'test-ref'},
 'feature/product/service/product':{productService:service},
 'lib/hook':{useApi(url){let data
  if(url?.startsWith('/products/'))data={id:'p',sku:'P',name:'Product',unit:'ea',locations:[{warehouse_id:'QLD',bin_id:'current',bin_code:'SEC1-L1-B01',qty:9}]}
  else if(url?.startsWith('/bins?'))data=bins[url.includes('NSW')?'NSW':'QLD']
  else if(url?.startsWith('/location-preference?'))data={id:url.includes('NSW')?'nsw':'recent',code:'Recent'}
  else if(url==='/inventory-mode')data={provider:'internal'}
  return {data,refetch:async()=>{}}
 }},
})
function render(id){cursor=0;return productForm({id,wh:'QLD'},service)}
let model=render('p')
assert.equal(model.bin,'current','Existing product storage takes precedence over another recent bin')
assert.equal(model.expected,9)
model.searchLocation('not selected')
assert.equal(render('p').bin,'','Typing a different location must clear the saved ID')
model=render('p');model.chooseLocation(bins.QLD[1]);model=render('p')
assert.equal(model.bin,'recent')
assert.equal(remembered[0].bin,'recent')
model.chooseWarehouse('NSW')
assert.equal(render('p').bin,'nsw','Changing warehouse must use that warehouse’s saved location')
states=[]
model=render(undefined)
assert.equal(model.bin,'recent')
assert.equal(model.starting,'0','A suggested location must never copy an existing stock quantity')
console.log('Existing-bin precedence, per-warehouse recent locations, explicit clearing and zero starting quantities passed.')
