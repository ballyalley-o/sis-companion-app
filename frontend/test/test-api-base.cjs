const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/lib/api.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText

const globalSource = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/config/global.config.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText

async function main() {
  for (const [origin, expected] of [[undefined, '/api'], ['', '/api'], ['https://example.test/', 'https://example.test/api'], ['http://localhost:8000///', 'http://localhost:8000/api']]) {
    const exports = {}
    const requests = []
    let reply = { ok: true, status: 200, json: async () => ({ ok: true }) }
    const config = {}
    vm.runInNewContext(globalSource, { exports: config, process: { env: { EXPO_PUBLIC_BACKEND_URL: origin } } })
    vm.runInNewContext(source, {
      exports,
      require: name => {
        if (name === 'lib/reason-suggestion') return {reasonAccount:()=>'',rememberReason:()=>{}}
        if (name === 'config/global.config') return config
        if (name === 'react-native') return { Platform: { OS: 'web' } }
        if (name === 'util/storage') return { storage: { secureSet: async () => {} } }
        throw new Error('Unexpected dependency: ' + name)
      },
      fetch: async (url, options) => {
        requests.push({ url, options })
        return reply
      },
    })
    assert.equal(exports.BASE, expected)
    await exports.api('/auth/login', { method: 'POST', body: { email: 'test@example.test', password: 'test-only' } })
    assert.equal(requests[0].url, expected + '/auth/login')
    assert.equal(requests[0].options.method, 'POST')
    assert.equal(requests[0].options.headers['Content-Type'], 'application/json')
    await exports.setToken('test-export-token')
    await exports.workbookResponse('NSW')
    assert.equal(requests[1].url, expected + '/export/workbook?warehouse_id=NSW')
    assert.equal(requests[1].options.headers.Authorization, 'Bearer test-export-token')
    assert.equal(requests[1].url.includes('test-export-token'), false)
    reply = {ok:false,status:409,json:async()=>({detail:{code:'sku_conflict',message:'Review duplicate SKU',product:{id:'existing'}}})}
    await assert.rejects(exports.api('/products'), error => error.message==='Review duplicate SKU' && error.status===409 && error.detail.product.id==='existing')
  }
  console.log('Login and workbook requests use the correct API origin; export credentials stay in headers, not URLs.')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
