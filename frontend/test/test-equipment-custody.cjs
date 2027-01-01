const assert=require('node:assert/strict'),React=require('react')
const {source}=require('./support/source.cjs')
const {CurrentOwner}=source('src/feature/equipment/component/current-owner.tsx',{'react-native':{View:'View'},'component/ui':{Body:'Body',Label:'Label'},'design/theme':{useTheme:()=>({colors:{}})}})
const text=tree=>Array.isArray(tree)?tree.map(text).join(' '):React.isValidElement(tree)?text(tree.props.children):String(tree??'')
const asset={allocation:{kind:'rig',tenure:'permanent',label:'R11'},current_loan:{driller_name:'Collector',rig_number:'R17'}}
const loaned=text(CurrentOwner({asset}))
assert.ok(loaned.includes('Permanent allocation'))
assert.ok(loaned.includes('RIG-11'))
assert.ok(loaned.replace(/\s+/g,' ').includes('Current holder: Collector · RIG-17'))
const assigned=text(CurrentOwner({asset:{allocation:asset.allocation}}))
assert.ok(assigned.includes('Not on loan'))
assert.ok(assigned.includes('RIG-11'))
console.log('Permanent allocation and current loan holder are labelled separately; assigned equipment without a loan is not shown as borrowed.')

for (const compact of [true, false]) {
  const attached = text(CurrentOwner({ compact, asset: { attached_to: { code: 'LGN137', rig_number: 'R21' } } }))
  assert.match(attached, /Attached to LGN137/)
  assert.match(attached, /Current holder: RIG-21/)
  assert.doesNotMatch(attached, /Unassigned/)
  const optional = text(CurrentOwner({ compact, asset: { optional_for: ['LGN137'] } }))
  if (!compact) assert.match(optional, /Listed in LGN137 · Not fitted/)
  assert.match(optional, /Not on loan/)
  assert.doesNotMatch(optional, /Attached to|Checklist for/)
}
