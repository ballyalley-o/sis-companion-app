const assert = require('node:assert/strict')
const fs = require('node:fs')
const {source} = require('./support/source.cjs')
const model=source('src/feature/count/model/variance.ts')
const pdfModel=source('src/feature/count/model/variance-pdf.ts')
const {jsPDF}=require('jspdf')
const all={scope:'all',search:''},only={scope:'variance',search:''}
const count={id:'sample',number:'CC-SAMPLE-01',name:'Sample stocktake - illustrative data',warehouse_id:'QLD',type:'stocktake',status:'open',created_by:'Sample counter',created_at:'2026-12-24T09:00:00+10:00',lines:[
 {id:'short',product_id:'p1',sku:'PVC-50',name:'50mm PVC screen',bin_id:'b1',bin_code:'SEC1-L1-B01',expected:40,counted:38,note:'Recount confirmed two missing',counted_by:'Sample counter',counted_at:'2026-12-24T09:15:00+10:00'},
 {id:'over',product_id:'p2',sku:'ROD-HQ',name:'HQ rod',bin_id:'b2',bin_code:'SEC1-L1-B02',expected:20,counted:23,note:'Three found in this bin',found:true},
 {id:'match',product_id:'p3',sku:'CASING-100',name:'100mm casing',bin_id:'b3',bin_code:'SEC2-L1-B01',expected:12,counted:12,note:''},
 {id:'zero',product_id:'p4',sku:'BITS-50',name:'50mm drill bit',bin_id:'b4',bin_code:'STOREROOM-SHELF',expected:5,counted:0,note:'Bin confirmed empty'},
 {id:'pending',product_id:'p5',sku:'AUGER',name:'Auger',bin_id:'b5',bin_code:'YARD-01',expected:6,counted:null,note:'Awaiting count'},
]}
const original=JSON.stringify(count),rows=model.varianceRows(count,all)
assert.equal(JSON.stringify(model.varianceSummary(count)),JSON.stringify({total:5,counted:4,shortages:2,overages:1,matched:1,pending:1}))
assert.equal(rows[4].counted,null);assert.equal(rows[4].variance,null);assert.equal(rows[3].variance,-5)
assert.deepEqual(Array.from(model.varianceRows(count,only),r=>r.id),['short','over','zero'])
assert.equal(model.varianceRows(count,{...all,search:'confirmed empty'})[0].id,'zero')
assert.equal(model.varianceRows(count,{...all,search:'STOREROOM'})[0].id,'zero')
assert.equal(model.varianceValue(null),'Uncounted');assert.equal(model.varianceValue(3),'+3');assert.equal(model.varianceValue(0),'0')
const csv=model.varianceCsv(count,rows,all)
assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('"5","0","-5","Shortage"'));assert.ok(csv.includes('"6","","","Uncounted"'))
assert.equal(model.csvCell('a,"b"\nc'),'"a,""b""\nc"')
for(const value of ['=SUM(A1:A2)','+cmd','@formula','-expression','  =FORMULA','\t=FORMULA'])assert.ok(model.csvCell(value).startsWith('"\''))
assert.equal(model.csvCell(-5),'"-5"')
assert.ok(model.varianceCsv(count,[],only).includes('No rows in selected view'))
const unsafe={...count,name:'<script>bad()</script>',lines:[{...count.lines[0],name:'<img onerror="bad()">',note:'<script>note()</script>'}]}
const html=model.varianceHtml(unsafe,model.varianceRows(unsafe,all),all)
assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('IN PROGRESS'))
assert.ok(model.varianceHtml({...count,status:'completed'},rows,all).includes('Completed count'))
assert.equal(JSON.stringify(count),original)
const doc=pdfModel.drawVariancePdf(new jsPDF({orientation:'landscape',unit:'mm',format:'a4'}),count,rows,all)
assert.ok(doc.internal.pageSize.getWidth()>doc.internal.pageSize.getHeight())
const many=Array.from({length:80},(_,i)=>({...rows[i%rows.length],id:'row-'+i,note:'Multi-page note '.repeat(i===0?800:8)}))
const long=pdfModel.drawVariancePdf(new jsPDF({orientation:'landscape',unit:'mm',format:'a4'}),count,many,all)
assert.ok(long.getNumberOfPages()>2)
const output=long.output();assert.equal((output.match(/\(Product \/ SKU\)/g)||[]).length,long.getNumberOfPages())
if(process.env.VARIANCE_SAMPLE_DIR){fs.mkdirSync(process.env.VARIANCE_SAMPLE_DIR,{recursive:true});fs.writeFileSync(process.env.VARIANCE_SAMPLE_DIR+'/stocktake-variance-example.pdf',Buffer.from(doc.output('arraybuffer')));fs.writeFileSync(process.env.VARIANCE_SAMPLE_DIR+'/stocktake-variance-multipage-check.pdf',Buffer.from(long.output('arraybuffer')))}
console.log('Stocktake variance filtering, zero/uncounted handling, safe CSV/HTML and repeating multi-page PDF tables passed.')
