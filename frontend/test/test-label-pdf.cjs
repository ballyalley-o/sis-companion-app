const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const qr = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'
let paired = false
let assetMode = null
let shipping = false
let sheet = false
let rows = [label('BIN 6', 'SEC4-L2-B06'), label('Shelf', 'STOREROOM-SHELF')]
function label(title, code) {
 return {querySelector(selector) {
  if(selector === '.n') return {textContent:title,style:{fontSize:'26pt'}}
  if(selector === '.c') return {textContent:code,style:{fontSize:'15pt'}}
  return {src:qr}
 }}
}
class DOMParser {parseFromString(){return {querySelectorAll:()=>rows,querySelector:selector=>selector.includes('asset-label') ? (assetMode ? {getAttribute:key=>key==='content'?assetMode:key==='data-columns'?(paired?'2':'1'):key==='data-width'?(paired?'78':assetMode.split('x')[0]):assetMode.split('x')[1]} : null) : sheet ? { getAttribute:key => key === "content" ? (shipping ? "shipping" : "a4") : key === "data-height" ? "150" : "5" } : null}}}

const exported = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'../src/feature/label/service/label-pdf.web.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exported,require:name=>name==='feature/label/model/asset'?require('./support/source.cjs').source('src/feature/label/model/asset.ts'):require(name),DOMParser,Blob})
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
 shipping=true
 rows=Array.from({length:6},(_,i)=>label('L2-B0'+i,'SEC1-L2-B0'+i))
 const roll=Buffer.from(await (await exported.labelPdf('shipping')).arrayBuffer()).toString('latin1')
 assert.match(roll,/\/Count 2\b/)
 const shippingBox=roll.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)/)
 assert.ok(Math.abs(Number(shippingBox[1])-283.4646)<0.01 && Math.abs(Number(shippingBox[2])-425.1969)<0.01)
 assetMode='38x19'
 rows=[{dataset:{asset:JSON.stringify({code:'LGN157',name:'Vehicle',serial:'SN123',home:'QLD',rego:'ABC123',data_uri:qr})}}]
 const assetPdf=Buffer.from(await (await exported.labelPdf('asset')).arrayBuffer()).toString('latin1')
 const assetBox=assetPdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)/)
 assert.ok(Math.abs(Number(assetBox[1])-38*72/25.4)<0.01 && Math.abs(Number(assetBox[2])-19*72/25.4)<0.01)
 assert.ok(assetPdf.includes('LGN157') && assetPdf.includes('SN123') && assetPdf.includes('ABC123'))
 paired=true
 rows=[rows[0],rows[0],rows[0]]
 const pair=Buffer.from(await (await exported.labelPdf('asset')).arrayBuffer()).toString('latin1')
 assert.match(pair,/\/Count 2\b/)
 assert.ok(Math.abs(Number(pair.match(/\/MediaBox \[0 0 ([\d.]+)/)[1])-78*72/25.4)<0.01)
 assert.equal(pair.match(/LGN157/g).length,3)
 assetMode=null
 rows=[]
 await assert.rejects(exported.labelPdf(''),/No labels/)
 console.log('Two-page 100 × 30 mm PDF, label content and empty selection handling passed.')
}
main().catch(error=>{console.error(error);process.exitCode=1})
