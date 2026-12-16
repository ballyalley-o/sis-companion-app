const assert = require('node:assert/strict')
const React = require('react')
const { source } = require('./support/source.cjs')
let cursor = 0, state = [], requests = [], staff = true
const ui = new Proxy({}, { get: (_, key) => key })
const Screen = source('src/feature/usage/screen/rig-usage.tsx', {
  react: { useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], value => state[index] = value] } },
  'react-native': { View: 'View', ScrollView: 'ScrollView', useWindowDimensions: () => ({ width: 390 }) },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
  'expo-router': { Redirect: 'Redirect' },
  'component/ui': ui,
    'component/date-field': { DateField: 'Field' },
  'component/tab-strip': { TabStrip: 'TabStrip' },
  'feature/usage/component/usage-charts': { UsageCharts: 'UsageCharts' },
  'feature/usage/component/usage-detail': { UsageDetail: 'UsageDetail' },
  'lib/hook': { useApi: url => { requests.push(url); return {} } },
  'state/auth': { useAuth: () => ({ user: { role: staff ? 'admin' : 'driller' } }), isStaff: () => staff, isRegionalManager: () => false },
  'design/theme': { spacing: {}, useTheme: () => ({ colors: {} }) },
}).RigUsageScreen
function nodes(node) { return Array.isArray(node) ? node.flatMap(nodes) : React.isValidElement(node) ? [node, ...nodes(node.props.children)] : [] }
function render(props) { cursor = 0; return nodes(Screen(props)) }
let tree = render({ rigId: 'rig/21', embedded: true })
assert.match(requests.at(-1), /rig_id=rig%2F21/)
assert(!tree.some(n => n.type === 'Header'), 'Embedded usage must share the rig account header')
assert(!tree.some(n => n.props.testIDPrefix === 'usage-warehouse'), 'Rig usage must not switch warehouse independently')
tree.find(n => n.props.testIDPrefix === 'usage-period').props.onChange('year')
render({ rigId: 'rig/21', embedded: true })
assert.match(requests.at(-1), /period=year/)
assert.match(requests.at(-1), /rig_id=rig%2F21/)
state = []
tree = render({ embedded: true })
assert(!requests.at(-1).includes('rig_id='), 'The account overview must allow all rig comparisons')
assert(tree.some(n => n.props.testIDPrefix === 'usage-warehouse'))
staff = false
render({ rigId: 'rig/21', embedded: true })
assert.equal(requests.at(-1), null, 'Existing reporting permissions must remain enforced')
console.log('Rig usage tabs preserve fixed rig scope across periods, account-wide comparisons, and reporting permissions.')
