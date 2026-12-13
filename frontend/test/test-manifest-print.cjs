const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const ts=require('typescript')
function node(){return {children:[],append(...children){this.children.push(...children)},appendChild(child){this.children.push(child)},prepend(child){this.children.unshift(child)},setAttribute(name,value){this[name]=value},click(){this.clicked=true}}}
let resolvePdf, rejectPdf, printed=0, shared=0, opened=0, preview
const device={userAgent:'Desktop',platform:'MacIntel',maxTouchPoints:0}
function fresh(){
 preview={closed:false,opener:{},location:{},focus(){},print(){printed++},close(){this.closed=true},addEventListener(){},navigator:{canShare:()=>true,share:async()=>{shared++}},document:{body:node(),head:node(),fonts:{ready:Promise.resolve()},open(){},write(html){this.html=html},close(){},createElement:()=>node()}}
 return preview
}
function load(file, dependencies, globals={}){
 const exported={}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/feature/order/service',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exported,require:dependencies,...globals})
 return exported
}
const web=load('print-manifest.web.ts',name=>name==='feature/print/service/preview.web'?(()=>{const module={};new Function('exports',ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/feature/print/service/preview.web.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(module);return module})():name.includes('manifest-layout')?{fitManifest:()=>1}:({manifestPdf:()=>new Promise((resolve,reject)=>{resolvePdf=resolve;rejectPdf=reject})}),{window:{open(){opened++;return preview},location:{origin:'https://app.test',href:'https://app.test/order/order'},focus(){}},navigator:device,File:class File{constructor(parts,name){this.name=name}},URL:{createObjectURL:()=> 'blob:manifest',revokeObjectURL(){}}})
const toolbar=()=>preview.document.body.children[0]
const button=label=>toolbar().children.find(node=>node.textContent===label)
async function main(){
 fresh();let job=web.printManifest({id:'order',manifest_id:'0014'},'<html>Manifest</html>')
 assert.equal(opened,1,'Reserve preview during the click')
 assert.ok(button('Back to order'))
 assert.equal(button('Back to order').href,'https://app.test/order/order')
 button('Choose printer / Print manifest').onclick()
 assert.equal(printed,1,'Print is usable before PDF preparation finishes')
 resolvePdf({});await job
 assert.equal(printed,1,'Manual print prevents a second automatic dialog')
 assert.equal(button('Share / Save PDF').disabled,false)
 assert.equal(button('Open PDF').href,'blob:manifest')
 button('Share / Save PDF').onclick();assert.equal(shared,1)
 button('Back to order').onclick({preventDefault(){}});assert.equal(preview.closed,true)
 fresh();device.userAgent='iPhone'
 job=web.printManifest({id:'order'},'html');resolvePdf({});await job
 assert.equal(printed,1,'iPhone has ready PDF actions without relying on automatic window.print')
 fresh();job=web.printManifest({id:'order'},'html');rejectPdf(Error('PDF failed'));await job
 assert.equal(button('Open PDF').hidden,true)
 button('Choose printer / Print manifest').onclick();assert.equal(printed,2,'PDF failure does not disable printing')
 const nativeCalls=[]
 const native=load('print-manifest.ts',name=>name==='feature/print/service/preview.web'?(()=>{const module={};new Function('exports',ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/feature/print/service/preview.web.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(module);return module})():name.includes('manifest-layout')?{manifestFitScript:'<script>fit()</script>'}:({Orientation:{landscape:'landscape'},printAsync:async options=>nativeCalls.push(options)}))
 await native.printManifest({},'native HTML')
 assert.equal(nativeCalls[0].orientation,'landscape')
 assert.equal(nativeCalls[0].html,'native HTML')
 console.log('Manifest toolbar, immediate print, visible-window sharing, Back, iPhone fallback, PDF failure and native landscape printing passed.')
}
main().catch(error=>{console.error(error);process.exitCode=1})
