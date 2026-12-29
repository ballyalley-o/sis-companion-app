const assert = require('node:assert/strict')
const { source } = require('./support/source.cjs')
let cursor = 0
const state = []
const records = new Map()
let effect
let serial = 0
const { useCatalogueDraft } = source('src/feature/draft/catalogue.tsx', {
  react: {
    useState(initial) {
      const i = cursor++
      if (!(i in state)) state[i] = initial
      return [state[i], value => { state[i] = value }]
    },
    useEffect(callback) { effect = callback },
  },
  'react-native': {},
  'component/ui': { useToast: () => () => {} },
  'design/theme': {},
  'design/motion': {},
  'lib/api': { uid: () => String(++serial) },
  'state/auth': { useAuth: () => ({ user: { id: 'reviewer' } }) },
  'util/storage': { storage: {
    async getItem(key, fallback) { return records.get(key) ?? fallback },
    async setItem(key, value) { records.set(key, value); return true },
  } },
})
function render() {
  cursor = 0
  return useCatalogueDraft('tool', 'QLD')
}
;(async () => {
  records.set('catalogue-draft:reviewer:QLD:tool', JSON.stringify({ quantity: '4' }))
  render()
  effect()
  await Promise.resolve()
  assert.equal(render().drafts[0].value.quantity, '4')
  await render().save({ quantity: '2' }, 'Hose')
  await render().save({ quantity: '5' }, 'Rod', true)
  assert.deepEqual(Array.from(render().drafts, row => row.title), ['Rod', 'Hose', 'Previous draft'])
  render().load(render().drafts[1].id)
  await render().save({ quantity: '7' }, 'Hose')
  assert.equal(render().drafts[1].value.quantity, '7')
  render().reset()
  assert.equal(render().current, undefined)
  const batch = [{ id: 'v71-tool', title: 'Jack', value: { quantity: '0' }, note: 'Rig count 2' }]
  await render().addBatch(batch)
  assert.equal(render().load('v71-tool').quantity, '0')
  render().clear()
  await new Promise(resolve => setImmediate(resolve))
  await render().addBatch(batch)
  assert.equal(render().drafts.length, 3)
  const target = render().drafts[1]
  render().load(target.id)
  assert.equal(await render().deleteDraft('wrong'), false)
  assert.equal(await render().deleteDraft(target.id), true)
  assert.equal(render().current, undefined)
  assert.deepEqual(Array.from(render().drafts, row => row.title), ['Rod', 'Previous draft'])
  console.log('Multiple drafts retain quantities, migrate legacy data and prevent reimport after publishing.')
})().catch(error => { console.error(error); process.exitCode = 1 })
