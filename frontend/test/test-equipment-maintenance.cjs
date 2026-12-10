const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const ts=require('typescript')
const exported={}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'../src/feature/equipment/model/maintenance.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exported})
const show=exported.maintenanceDisplay
assert.equal(show('Service overdue',true).label,'Service overdue')
assert.equal(show('Fit for use',true).label,'Service overdue','Date-based overdue takes precedence without repeating both labels')
assert.equal(show('Due for service - Fit for use').label,'Service due')
assert.equal(show('Fit for use - Due for service').label,'Service due')
assert.equal(show('Fit for use').tone,'success')
assert.equal(show('Awaiting inspection').label,'Awaiting inspection','Custom condition labels remain available')
console.log('Maintenance status produces one concise label while retaining custom values.')
