const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const ts=require('typescript')
function load(relative, dependencies) {
 const exported={}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src',relative),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exported,require:dependencies})
 return exported
}
const model=load('feature/order/model/manifest.ts',()=>({orderStatus:()=> 'Ready'}))
const pdf=load('feature/order/service/manifest-pdf.web.ts',name=>name==='jspdf'?require(name):model)
const order={id:'test',manifest_id:'0014',dispatch_type:'freight',status:'ready',warehouse_id:'QLD',customer_name:'Test Customer',representative_name:'Collector',delivery_address:'DESTINATION-ONLY-ONCE',freight_handler:'Carrier',pallet_count:2,stillage_count:0,notes:'Handle carefully',items:Array.from({length:70},(_,index)=>({name:'Test product '+index,sku:'SKU-'+index,qty:2,allocated_qty:2,needs_po:false}))}
async function main(){
 const before=JSON.stringify(order)
 const blob=await pdf.manifestPdf(order)
 const data=Buffer.from(await blob.arrayBuffer()).toString('latin1')
 assert.ok(data.startsWith('%PDF-'))
 assert.ok(Number(data.match(/\/Count (\d+)/)[1])>1,'Long orders paginate')
 assert.ok(data.includes('SKU-69'),'Last line is retained')
 assert.ok(data.includes('RELEASED BY - SIS'))
 assert.ok(data.includes('COLLECTED BY - CARRIER / DRIVER'))
 assert.equal(data.split('DESTINATION-ONLY-ONCE').length-1,1,'Address appears in details only')
 assert.equal(JSON.stringify(order),before,'PDF generation does not allocate stock')
 const draft=Buffer.from(await (await pdf.manifestPdf({...order,status:'cancelled',items:order.items.slice(0,1)})).arrayBuffer()).toString('latin1')
 assert.ok(draft.includes('CANCELLED - NOT FOR DISPATCH'))
 console.log('Manifest PDF pagination, last item, signature, destination placement, cancellation status and read-only generation passed.')
}
main().catch(error=>{console.error(error);process.exitCode=1})
