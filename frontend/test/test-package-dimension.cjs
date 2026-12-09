const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript')
const model={}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/feature/order/model/package-dimension.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:model})
const row={kind:'pallet',package_number:1,length_mm:1200,width_mm:1000,height_mm:900}
const counts={pallet:2,carton:1,stillage:1,other:1}
assert.equal(model.packageVolume(row),1.08)
assert.equal(model.packageDimensionLabel(row),'Pallet 1: 1200 x 1000 x 900 mm (1.08 m3)')
const draft=model.packageDraft([row])
assert.equal(draft[0].length_mm,'1200')
assert.equal(model.readPackageDimensions(draft,counts)[0].height_mm,900)
for(const height_mm of ['', '-1', 'NaN', '100001'])assert.throws(()=>model.readPackageDimensions([{...draft[0],height_mm}],counts),/length, width and height/)
assert.throws(()=>model.readPackageDimensions([draft[0],draft[0]],counts),/packing totals/)
assert.throws(()=>model.readPackageDimensions([{...draft[0],package_number:3}],counts),/packing totals/)
console.log('Millimetre volume conversion, per-package labels, editing round-trip and invalid measurements passed.')
