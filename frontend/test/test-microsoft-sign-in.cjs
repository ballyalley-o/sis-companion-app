const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/component/microsoft-sign-in.tsx'), 'utf8') + '\nexport { Authorization }', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText
const challenge = { id: 'challenge', nonce: 'server-nonce', tenant_id: 'tenant', client_id: 'client' }
async function check(purpose, cancelled = false) {
  const event = []
  let requestConfig
  let finished = 0
  const exports = {}
  vm.runInNewContext(source, { exports, require: name => {
    if (name === 'react') return { useState: v => [v, () => {}], useMemo: fn => fn(), useEffect() {} }
    if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
    if (name === 'react/jsx-runtime') return require(name)
    if (name === 'react-native') return { Platform: { OS: 'web' }, View: 'View' }
    if (name === 'expo-constants') return { default: {}, ExecutionEnvironment: { StoreClient: 'storeClient' } }
    if (name === 'expo-web-browser') return { maybeCompleteAuthSession() {} }
    if (name === 'expo-auth-session') return {
      ResponseType: { Code: 'code' }, makeRedirectUri: () => 'http://localhost:8081/auth/microsoft',
      useAuthRequest: config => { requestConfig = config; return [{ codeVerifier: 'private-verifier' }, null, async () => { event.push('prompt'); return cancelled ? { type: 'cancel' } : { type: 'success', params: { code: 'code' } } }] },
      exchangeCodeAsync: async config => { assert.equal(config.extraParams.code_verifier, 'private-verifier'); event.push('exchange'); return { idToken: 'microsoft-id-token' } },
    }
    if (name === '@tanstack/react-query') return { useQueryClient: () => ({ invalidateQueries: async () => event.push('invalidate') }) }
    if (name === 'lib/api') return {
      api: async (url, config) => { assert.equal(url, '/account/microsoft'); assert.equal(config.method, 'POST'); assert.equal(config.body.challenge_id, challenge.id); assert.equal(config.body.id_token, 'microsoft-id-token'); event.push('link'); return { access_token: 'sis-session' } },
      setToken: async token => { assert.equal(token, 'sis-session'); event.push('store-sis-session') },
    }
    if (name === 'lib/hook') return {}
    if (name === 'route/path') return { PATH: { MICROSOFT_CALLBACK: '/auth/microsoft' } }
    if (name === 'state/auth') return { useAuth: () => ({ loginWithMicrosoft: async (id, token) => { assert.equal(id, challenge.id); assert.equal(token, 'microsoft-id-token'); event.push('login') }, refreshUser: async () => event.push('refresh') }) }
    if (name === 'component/ui') return { Button: 'Button', useToast: () => () => {} }
    if (name === 'design/theme') return { spacing: {} }
    throw new Error('Unexpected module: ' + name)
  } })
  const button = exports.Authorization({ challenge, purpose, onFinish: () => finished++ })
  assert.equal(requestConfig.usePKCE, true)
  assert.equal(requestConfig.responseType, 'code')
  assert.equal(requestConfig.extraParams.nonce, challenge.nonce)
  button.props.onPress()
  assert.deepEqual(event, ['prompt'], 'browser prompt must open synchronously from the tap, before any network work')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(finished, 1)
  if (cancelled) assert.deepEqual(event, ['prompt'])
  else if (purpose === 'login') assert.deepEqual(event, ['prompt', 'exchange', 'login'])
  else assert.deepEqual(event, ['prompt', 'exchange', 'link', 'store-sis-session', 'refresh', 'invalidate'])
}
async function main() {
  await check('login')
  await check('link')
  await check('login', true)
  console.log('Microsoft popup opens directly from a tap; PKCE/nonce are supplied; linking stores only the SIS session; cancellation does not log in.')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
