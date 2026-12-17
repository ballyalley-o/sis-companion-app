const assert = require('node:assert/strict')
const { source } = require('./support/source.cjs')
let state = [], cursor = 0, calls = [], refresh = 0, opened, message
const { useEquipmentCreate: createModel } = source('src/feature/equipment/hook/use-equipment-create.ts', {
  react: { useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], value => state[index] = typeof value === 'function' ? value(state[index]) : value] } },
  'lib/api': { uid: () => 'stable-'+Math.random().toString(36).slice(2), api() { throw Error('Use the injected equipment service') } },
})
const callbacks = { refresh: async () => { refresh++ }, open: id => opened = id, notify: text => message = text }
let fail = false
const service = { create: async body => { calls.push(body); if (fail) throw Error('Connection interrupted'); return { id: 'created-kit' } } }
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
  model.setDraft({ name: 'Stock kit', category: 'Plant and equipment', warehouse_id: 'QLD' })
  model.setContents([{ name: 'Hose', quantity: '3', stock_product_id: 'p1', stock_sku: 'H1', stock_bin_id: 'b1', stock_bin_code: 'SEC1-L1-B01', stock_unit: 'ea', issue_from_stock: true }])
  model = render()
  const beforeReview = calls.length
  await model.save(); model = render()
  assert.equal(calls.length, beforeReview, 'Stock is not issued before confirmation')
  assert.equal(model.stockReview, true)
  fail = true
  await model.confirmStock(); model = render()
  assert.equal(model.canClose, false, 'Unknown saves keep the original submission for recovery')
  const submitted = calls.at(-1)
  assert.equal(submitted.confirm_stock_issue, true)
  assert.equal(submitted.stock_issues[0].bin_id, 'b1')
  fail = false
  await model.confirmStock(); model = render()
  assert.deepEqual(calls.at(-1), submitted, 'Retry uses identical quantities, source bins and reference')
  assert.equal(model.stockBody, null)
  assert.equal(model.contents.length, 0)
  console.log('Equipment creation validates before saving, protects uploads, preserves failed drafts and posts the existing payload through an injected service.')
})().catch(error => { console.error(error);process.exitCode = 1 })
