const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const ts=require('typescript')
const order=[]
let printed,closed=0,fail=false
const exported={}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'../src/feature/equipment/service/print-label.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exported,require(name){
 if(name==='feature/label/model/asset')return require('./support/source.cjs').source('src/feature/label/model/asset.ts')
 if(name==='lib/api')return {api:async url=>{order.push(url);if(fail)throw new Error('Unavailable');if(url.startsWith('/equipment/'))return {code:'CURRENT-ID',name:'Updated name',serial_number:'SN-123',qr_payload:'https://siscompanion.vercel.app/equipment/stable'};return {data_uri:'data:image/png;base64,AA=='}}}
 assert.equal(name,'lib/tool/label')
 return {createLabelPrintJob(){order.push('reserve');return {close(){closed++}}},printLabels:async labels=>{printed=labels}}
}})
;(async()=>{
 await exported.printEquipmentLabel({code:'LGN157',name:'Light Vehicle',qr_payload:'https://siscompanion.vercel.app/equipment/stable'})
 assert.equal(order[0],'reserve')
 assert.equal(decodeURIComponent(order[1].split('payload=')[1]),'https://siscompanion.vercel.app/equipment/stable')
 assert.equal(printed[0].title,'LGN157');assert.equal(printed[0].code,'Light Vehicle');assert.equal(printed[0].qr_alt,'Equipment QR code')
 await exported.printEquipmentLabel({id:'stable',code:'OLD-ID',name:'Old name'})
 assert.equal(printed[0].serial,'SN-123')
 assert.equal(printed[0].title,'CURRENT-ID','Register printing fetches the current identity before building the label')
 fail=true
 await assert.rejects(exported.printEquipmentLabel({code:'LEGACY',name:'Kit'}),/Unavailable/)
 assert.equal(closed,1,'Failed QR requests close the reserved print preview')
 console.log('Equipment labels reserve the window synchronously, use stable QR links and close failed jobs.')
})().catch(e=>{console.error(e);process.exitCode=1})
