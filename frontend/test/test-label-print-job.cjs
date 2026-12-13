const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const ts=require('typescript')
function element(){return {children:[],style:{},append(...children){this.children.push(...children)},appendChild(child){this.children.push(child)},prepend(child){this.children.unshift(child)}}}
let opened=0, printed=0, shared=0, decoded
const button=[]
const preview={addEventListener(){},closed:false,navigator:{canShare:()=>true,share:async()=>{shared++}},opener:{},focus(){},print(){printed++},close(){this.closed=true},document:{title:'',body:element(),head:element(),images:[{decode:()=>new Promise(resolve=>decoded=resolve)}],open(){},write(html){this.html=html},close(){},createElement(tag){const value=element();if(tag==='button')button.push(value);return value}}}
const exported={}
const device={userAgent:'Desktop',platform:'MacIntel',maxTouchPoints:0}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/feature/label/service/print-job.web.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exported,File:class File{},window:{location:{href:'https://sis.test/equipment/kit'},open(){opened++;return preview}},navigator:device,URL:{createObjectURL:()=> 'blob:labels',revokeObjectURL(){}},require(name){if(name==='feature/print/service/preview.web'){const module={};new Function('exports',ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/feature/print/service/preview.web.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(module);return module}assert.equal(name,'./label-pdf.web');return {labelPdf:async()=>({})}}})
async function main(){
 const job=exported.createLabelPrintJob()
 assert.equal(opened,1,'Reserve the print window before an async label fetch')
 assert.equal(preview.opener,null)
 const printing=job.print('<html><body>Labels only</body></html>')
 assert.equal(printed,0,'Wait for QR images before printing')
 assert.equal(button[0].disabled,true)
 decoded()
 await printing
 assert.equal(printed,1)
 assert.ok(preview.document.html.includes('Labels only'))
 assert.equal(button[0].disabled,false)
 button[0].onclick()
 assert.equal(printed,2,'Manual retry opens the print dialog with a fresh gesture')
 assert.equal(button[1].disabled,false,'PDF sharing is available after preparation')
 assert.equal(preview.document.body.children[0].children[2].href,'blob:labels')
 assert.equal(preview.document.body.children[0].children[3].textContent,'Back to app')
 const pdfLink=preview.document.body.children[0].children[2]
 pdfLink.onclick({preventDefault(){}})
 assert.equal(pdfLink.textContent,'Back to labels')
 pdfLink.onclick({preventDefault(){}})
 assert.equal(pdfLink.textContent,'Open printable PDF')
 job.close()
 assert.equal(preview.closed,true)
 await assert.rejects(job.print('labels'),/closed/)
 preview.closed=false
 device.userAgent='iPhone'
 const phoneJob=exported.createLabelPrintJob()
 const phonePrinting=phoneJob.print('<html>Phone labels</html>')
 decoded()
 await phonePrinting
 assert.equal(printed,2,'iPhone keeps a ready PDF without relying on automatic window.print')
 assert.equal(button[3].disabled,false)
 button[3].onclick()
 assert.equal(shared,1,'Share uses the visible print window and a direct tap')
 let returned
 preview.location={replace(url){returned=url}}
 const phoneToolbar=preview.document.body.children[0]
 phoneToolbar.children[3].onclick({preventDefault(){}})
 assert.equal(returned,'https://sis.test/equipment/kit','Back navigates in the preview when closing is unavailable')
 phoneJob.close()
 console.log('Print window is reserved during the click, QR images load before printing, and printer-dialog retry remains available.')
}
main().catch(error=>{console.error(error);process.exitCode=1})
