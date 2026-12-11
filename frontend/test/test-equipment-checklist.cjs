const assert=require('node:assert/strict')
const ts=require('typescript'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
function load(file,dependencies={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:n=>dependencies[n]});return exports}
const setup=load('../src/feature/equipment/model/setup.ts')
const form=load('../src/feature/equipment/model/checklist-form.ts',{'feature/equipment/model/setup':setup,'feature/equipment/model/nickname':load('../src/feature/equipment/model/nickname.ts')})
const e={code:'KIT1',name:'<script>alert(1)</script>',nickname:'Blue & green',serial_number:'SN123',kit_items:[{name:'Hose',quantity:7.5,quantity_mode:'measurement',measurement_unit:'m',missing_quantity:0.5,missing_note:'Short length'}]}
const html=form.checklistHtml(e)
assert(!html.includes('<script>'))
for(const word of ['SN123','Blue &amp; green','7.5 m','0.5 m','Sign out','Return','Equipment Loan Form','Planned collection date','Expected return date','Received by / current holder','Receiver signature','Date signed']) assert(html.includes(word))
assert.equal(form.checklistRows(e)[0].expected,'7.5 m')
assert(form.checklistHtml({code:'EMPTY',name:'Empty kit'}).includes('No separate kit contents recorded'))
console.log('Printable checklist units, shortages, identity and HTML escaping passed')

const multi=form.checklistHtml({...e,nickname:'Legacy',nicknames:['Blue kit','Transport kit']})
assert(multi.includes('Blue kit, Transport kit'))
assert(!multi.includes('Legacy'))
const nick=load('../src/feature/equipment/model/nickname.ts')
assert.equal(nick.equipmentNicknames({nickname:'Old kit'})[0],'Old kit')
assert.equal(nick.equipmentNicknames({nickname:'Old kit',nicknames:[]}).length,0)
