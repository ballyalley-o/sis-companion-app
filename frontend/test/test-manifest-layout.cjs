const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const exported={}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/feature/order/model/manifest-layout.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exported})
function fixture(height){
 const page={style:{zoom:'1',setProperty(key,value){this[key]=value}},getBoundingClientRect(){const s=Number(this.style.zoom);return {height:height*s+45*(1-s)}}}
 let removed=0
 const document={querySelector:()=>page,body:{appendChild(){}},createElement:()=>({style:{},getBoundingClientRect:()=>({height:730}),remove(){removed++}})}
 return {page,document,removed:()=>removed}
}
for(const height of [500,1000,2000,5000]){
 const test=fixture(height)
 const scale=exported.fitManifest(test.document)
 assert.ok(test.page.getBoundingClientRect().height<=728.01,'Fit includes fractional-border rounding')
 assert.ok(scale>0&&scale<=1)
 const again=exported.fitManifest(test.document)
 assert.equal(scale,again,'Repeated print does not shrink progressively')
 assert.equal(test.removed(),2)
 const native=fixture(height),events={}
 vm.runInNewContext(exported.manifestFitScript.replace(/^<script>|<\/script>$/g,''),{document:native.document,window:{addEventListener:(name,fn)=>events[name]=fn}})
 assert.ok(native.page.getBoundingClientRect().height<=728.01,'Native print bridge fits as well')
 events.beforeprint()
 assert.ok(native.page.getBoundingClientRect().height<=728.01)
}
assert.equal(exported.fitManifest({querySelector:()=>null}),1)
console.log('One-page fitting, border-rounding correction, repeat printing and native HTML fitting passed.')
