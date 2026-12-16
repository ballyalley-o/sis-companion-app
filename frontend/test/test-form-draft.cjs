const assert = require('node:assert/strict')
const React = require('react')
const { source } = require('./support/source.cjs')
function harness(file, params, record) {
  let state = [], cursor = 0, data = record
  const ui = new Proxy({}, { get: (_, key) => key === 'useToast' ? () => () => {} : key })
  const component = source(file, {
    react: { useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], value => state[index] = typeof value === 'function' ? value(state[index]) : value] }, useMemo: fn => fn(), useRef: value => ({ current: value }) },
    'feature/preset/component/preset-field': { PresetField: props => React.createElement('Field',props) },
    'react-native': { View: 'View', Pressable: 'Pressable' },
    'react-native-keyboard-controller': { KeyboardAwareScrollView: 'ScrollView', KeyboardStickyView: 'Sticky' },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
    'expo-router': { useLocalSearchParams: () => params, useRouter: () => ({ push() {}, replace() {} }) },
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries() {} }) },
    'state/auth': { useAuth: () => ({ user: { name: 'Manager', role: 'admin' } }), isRegionalManager: () => false },
    'lib/hook': { fmtDate: value => value, useApi: url => ({ data: !url ? undefined : url?.startsWith('/kits?') || url === '/rigs' || url === '/drillers' || url === '/zoho/sync-log' || url?.startsWith('/products') ? [] : data, refetch() {} }) },
    'lib/api': { api: async () => ({}) },
    'component/ui': ui,
    'component/date-field': { DateField: props => React.createElement('Field',props) },
    'component/feature-gate': { FeatureGate: 'FeatureGate' },
    'component/suggest': { CommonItems: 'CommonItems', DidYouMean: 'DidYouMean' },
    'component/google-maps-address': { GoogleMapsAddress: 'GoogleMapsAddress' },
    'design/theme': { makeStyles: () => () => ({}), spacing: {}, radius: {}, useTheme: () => ({ colors: {} }) },
    'expo-web-browser': {},
    'config/global.config': { GLOBAL: { BACKEND_URL: 'https://api.test' } },
  }).default
  function nodes(node) { return Array.isArray(node) ? node.flatMap(nodes) : React.isValidElement(node) ? [node, ...nodes(typeof node.type === 'function' ? node.type(node.props) : node.props.children)] : [] }
  function render() { cursor = 0; return nodes(React.createElement(component)) }
  function field(id) { const item = render().find(node => node.props.testID === id); assert(item, 'Missing ' + id); return item.props }
  return { render, field, refresh(value) { data = value } }
}
const item = { product_id: 'p', sku: 'P1', name: 'Material', unit: 'ea', qty: 2 }
const kit = harness('app/kit/[id].tsx', { id: 'kit-1' }, { name: 'Saved kit', warehouse_id: 'NSW', rig_number: 'LGN021', items: [item] })
kit.render();assert.equal(kit.field('kit-name-input').value, 'Saved kit')
kit.field('kit-name-input').onChangeText('Edited kit');kit.refresh({ name: 'Server refresh', items: [item] })
assert.equal(kit.field('kit-name-input').value, 'Edited kit', 'A refresh must not overwrite kit edits')
const trip = harness('app/trips/new.tsx', { id: 'trip-1' }, { warehouse_id: 'QLD', driller_name: 'Driller', rig_number: 'LGN021', site: 'Saved site', address: 'Address', start_date: '2026-12-13', end_date: '2026-12-14', notes: '', items: [item] })
trip.render();assert.equal(trip.field('trip-site-input').value, 'Saved site')
trip.field('trip-site-input').onChangeText('Edited site');trip.refresh({ site: 'Server refresh', items: [item] })
assert.equal(trip.field('trip-site-input').value, 'Edited site')
const zoho = harness('app/zoho.tsx', {}, { client_id: 'server-id', client_secret: 'must-not-copy', selected_mode: 'mock', connected: false })
assert.equal(zoho.field('zoho-client-secret-input').value, '')
zoho.field('zoho-client-id-input').onChangeText('edited-id');zoho.refresh({ client_id: 'new-server-id' })
assert.equal(zoho.field('zoho-client-id-input').value, 'edited-id')
console.log('Saved kit/trip forms hydrate once, user edits survive refreshes, and Zoho drafts never inherit a stored secret.')
