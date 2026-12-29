const assert = require('node:assert/strict')
const { source } = require('./support/source.cjs')
let state = [], cursor = 0, calls = [], refresh = 0, opened, message
const { useEquipmentCreate: createModel } = source('src/feature/equipment/hook/use-equipment-create.ts', {
  react: { useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], value => state[index] = typeof value === 'function' ? value(state[index]) : value] } },
  'feature/draft/catalogue': {useCatalogueDraft:()=>({})},
 'lib/api': { api() { throw Error('Use the injected equipment service') } },
})
const callbacks = { refresh: async () => { refresh++ }, open: id => opened = id, notify: text => message = text }
let fail = false
const service = { duplicate: async () => ({source_id:'source',draft:{name:'Kit 2',code:'KIT02',category:'Plant and equipment',warehouse_id:'QLD',serial_number:'NEW-SERIAL',serial_reference_token:'TOKEN',generate_serial:'yes',duplicate_source_id:'source'},kit_items:[{name:'Hose',quantity:3,stock_product_id:'p'}],nicknames:['Blue kit']}), create: async body => { calls.push(body); if (fail) throw Error('Connection interrupted'); return { id: 'created-kit' } } }
function render() { cursor = 0; return createModel('QLD', callbacks, service) }
;(async () => {
  let model = render()
  await model.save();assert.equal(calls.length, 0, 'Invalid drafts never call the API')
  model.setDraft({ name: ' Field kit ', category: 'Satellite communications', warehouse_id: 'NSW', serial_number: 'SER-1', code: ' KIT-1 ', home_bin_id: 'stable-bin' })
  model.setNicknames(['Blue kit']);model.setContents([{ name: 'Cable', quantity: '2' }])
  model = render();assert.equal(model.canSave, true)
  model.setPhotoBusy(true);model = render();assert.equal(model.canSave, false);assert.equal(model.canClose, false)
  await model.save();assert.equal(calls.length, 0)
  model.setPhotoBusy(false);model = render();fail = true
  await model.save();model = render();assert.equal(model.draft.serial_number, 'SER-1');assert.equal(refresh, 0)
  assert.equal(message, 'Connection interrupted')
  fail = false;await model.save();model = render()
  assert.equal(calls.at(-1).name, 'Field kit');assert.equal(calls.at(-1).code, 'KIT-1')
  assert.equal(calls.at(-1).home_bin_id, 'stable-bin');assert.equal(calls.at(-1).kit_items[0].quantity, 2)
  assert.equal(refresh, 1);assert.equal(opened, 'created-kit');assert.equal(model.draft.warehouse_id, 'QLD')
  assert.equal(model.contents.length, 0)
  await model.duplicate('source');model=render()
  assert.equal(model.creating,true)
  assert.equal(model.draft.code,'KIT02')
  assert.equal(model.draft.serial_number,'NEW-SERIAL')
  assert.equal(model.draft.generate_serial,'yes')
  assert.equal(model.referencePhotos.length,0)
  assert.equal(model.contents[0].stock_product_id,'p')
  assert.equal(calls.at(-1).duplicate_source_id,undefined,'Preview did not create a record')
  await model.save();model=render()
  assert.equal(calls.at(-1).duplicate_source_id,'source')
  assert.equal(calls.at(-1).serial_reference_token,'TOKEN')
  console.log('Equipment creation validates before saving, protects uploads, preserves failed drafts and posts the existing payload through an injected service.')
})().catch(error => { console.error(error);process.exitCode = 1 })
