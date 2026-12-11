const assert = require('node:assert/strict')
const ts = require('typescript'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path')
function load(file, dependencies = {}) {
  const exports = {}
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports, require: name => dependencies[name] })
  return exports
}
const route = load('../src/route/path.ts')
const {notificationDestination: target} = load('../src/feature/notification/model/destination.ts', {'route/path': route})
for (const type of ['request', 'stock_request', 'take_request', 'return_request']) {
  const result = target({type, id: 'request-123'})
  assert.equal(result.pathname, route.PATH.REQUEST_DETAIL)
  assert.equal(result.params.id, 'request-123')
}
assert.equal(target({type:'receipt',id:'r1'}).pathname, route.PATH.RECEIPT_DETAIL)
assert.equal(target({type:'reorder',id:'po1'}).params.id, 'po1')
for (const ref of [undefined, {}, {type:'request',id:' '}, {type:'unknown',id:'1'}, {type:'constructor',id:'1'}, {type:'__proto__',id:'1'}, {type:'order',id:42}]) assert.equal(target(ref),null)
console.log('Specific notification destinations and malformed references passed')
