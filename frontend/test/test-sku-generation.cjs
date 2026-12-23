const assert = require('node:assert/strict')
const { source } = require('./support/source.cjs')
let state = [], cursor = 0, effectStarted = false, cleanup, calls = 0, changes = [], notices = [], generate
const component = source('src/feature/product/component/sku-field.tsx', {
  react: {
    useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], value => { state[i] = value }] },
    useRef(initial) { const i = cursor++; if (!(i in state)) state[i] = { current: initial }; return state[i] },
    useEffect(effect) { if (!effectStarted) { effectStarted = true; cleanup = effect() } },
  },
  'react-native': { View: 'View' },
  'component/ui': { Field: 'Field', Button: 'Button', useToast: () => (message, type) => notices.push({ message, type }) },
  'feature/product/service/product': { productService: { generateSku: () => { calls++; return generate() } } },
})
function reset() { state = []; cursor = 0; effectStarted = false; calls = 0; changes = []; notices = []; generate = async () => ({ sku: 'SIS-012345ABCDEF' }) }
function render(value = '', editable = true) { cursor = 0; return component.SkuField({ value, editable, testID: 'test-sku', onChangeText: value => changes.push(value) }).props.children }
;(async () => {
  reset()
  let [field, button] = render('SUPPLIER-EXISTING')
  assert.equal(field.props.value, 'SUPPLIER-EXISTING')
  assert.equal(calls, 0, 'Existing SKUs must not be changed automatically')
  await button.props.onPress()
  assert.deepEqual(changes, ['SIS-012345ABCDEF'])
  reset()
  ;[field, button] = render('LOCKED', false)
  assert.equal(button.props.disabled, true)
  await button.props.onPress()
  assert.equal(calls, 0)
  reset()
  generate = async () => { throw Error('No connection') }
  await render('KEEP-ME')[1].props.onPress()
  assert.equal(changes.length, 0)
  assert.equal(notices[0].message, 'No connection')
  reset()
  let finish
  generate = () => new Promise(resolve => { finish = resolve })
  const first = render('OLD')[1].props.onPress()
  await render('OLD')[1].props.onPress()
  assert.equal(calls, 1, 'Rapid clicks must not issue duplicate requests')
  assert.equal(render('OLD')[0].props.editable, false)
  render('NEW-MANUAL-VALUE')
  finish({ sku: 'SIS-012345ABCDEF' })
  await first
  assert.equal(changes.length, 0, 'A stale suggestion must not overwrite a changed field')
  reset()
  generate = () => new Promise(resolve => { finish = resolve })
  const pending = render('')[1].props.onPress()
  cleanup()
  finish({ sku: 'SIS-012345ABCDEF' })
  await pending
  assert.equal(changes.length, 0, 'Removed rows must not accept a late suggestion')
  console.log('SKU generation preserves existing values, supports retries and blocks stale or disabled writes.')
})().catch(error => { console.error(error); process.exitCode = 1 })
