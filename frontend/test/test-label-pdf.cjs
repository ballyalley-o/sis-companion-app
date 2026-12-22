const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const qr = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'
let sheet = false
let rows = [label('BIN 6', 'SEC4-L2-B06'), label('Shelf', 'STOREROOM-SHELF')]
function label(title, code) {
 return {querySelector(selector) {
  if(selector === '.n') return {textContent:title,style:{fontSize:'26pt'}}
  if(selector === '.c') return {textContent:code,style:{fontSize:'15pt'}}
  return {src:qr}
 }}
}
class DOMParser {parseFromString(){return {querySelectorAll:()=>rows,querySelector:()=>sheet ? {} : null}}}
const exported = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'../src/feature/label/service/label-pdf.web.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exported,require,DOMParser,Blob})
async function main(){
 const blob=await exported.labelPdf('fixture')
 const pdf=Buffer.from(await blob.arrayBuffer()).toString('latin1')
 assert.ok(pdf.startsWith('%PDF-'))
 assert.match(pdf,/\/Count 2\b/)
 assert.match(pdf,/\/MediaBox \[0 0 283\.464[\d.]* 85\.039/)
 assert.ok(pdf.includes('SEC4-L2-B06'))
 sheet=true
 rows=Array.from({length:17},(_,i)=>label('ITEM '+i,'CODE'+i))
 const a4=Buffer.from(await (await exported.labelPdf('sheet')).arrayBuffer()).toString('latin1')
 assert.match(a4,/\/Count 2\b/)
 const box=a4.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)/)
 assert.ok(Math.abs(Number(box[1])-595.28)<0.01 && Math.abs(Number(box[2])-841.89)<0.01)
 assert.ok(a4.includes('ITEM 16'))
 rows=[]
 await assert.rejects(exported.labelPdf(''),/No labels/)
 console.log('Two-page 100 × 30 mm PDF, label content and empty selection handling passed.')
}
main().catch(error=>{console.error(error);process.exitCode=1})
