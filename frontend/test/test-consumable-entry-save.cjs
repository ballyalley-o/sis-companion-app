const assert = require('node:assert/strict')
const {source} = require('./support/source.cjs')
const {saveConsumableEntries} = source('src/feature/rig/component/consumable-entry-save.ts')
;(async () => {
 const rows = ['a','b'].map(id => ({id, name:id, sku:id, unit:'ea', quantity:'2', ref:'stable-'+id}))
 const calls = [], progress = []
 let fail = true
 const save = async row => {calls.push(row.ref); if(row.id === 'b' && fail) throw new Error('Offline')}
 const first = await saveConsumableEntries(rows, save, value => progress.push(value))
 assert.equal(first[0].saved,true)
 assert.equal(first[1].error,'Offline')
 assert.equal(rows[0].saved,undefined)
 fail = false
 const next = await saveConsumableEntries(first,save,()=>{})
 assert.ok(next.every(row => row.saved))
 assert.deepEqual(calls,['stable-a','stable-b','stable-b'])
 assert.equal(progress.length,2)
 console.log('Multi-consumable partial saves retain stable references, skip successful rows and preserve the draft on retry.')
})().catch(error => {console.error(error);process.exitCode=1})
