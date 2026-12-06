const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const ts=require('typescript')
function element(){return {children:[],append(...children){this.children.push(...children)},appendChild(child){this.children.push(child)},prepend(child){this.children.unshift(child)}}}
let opened=0, printed=0, decoded
const button=[]
const preview={closed:false,opener:{},focus(){},print(){printed++},close(){this.closed=true},document:{title:'',body:element(),head:element(),images:[{decode:()=>new Promise(resolve=>decoded=resolve)}],open(){},write(html){this.html=html},close(){},createElement(tag){const value=element();if(tag==='button')button.push(value);return value}}}
const exported={}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/feature/label/service/print-job.web.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exported,window:{open(){opened++;return preview}},require(){throw Error('Unexpected runtime import')}})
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
 job.close()
 assert.equal(preview.closed,true)
 await assert.rejects(job.print('labels'),/closed/)
 console.log('Print window is reserved during the click, QR images load before printing, and printer-dialog retry remains available.')
}
main().catch(error=>{console.error(error);process.exitCode=1})
