const assert = require('node:assert/strict')
const React = require('react')
let state = []
let cursor = 0
let width = 1200
let user = { id: 'a', name: 'Admin', role: 'admin', warehouse_id: 'QLD' }
const push = []
const request = []
let refreshed = 0
let recordUrl = ''
const kit = { id: 'e1', code: 'KIT-1', name: 'Satellite kit', warehouse_id: 'QLD', serial_number: 'SERIAL', equipment_type: 'Satellite communications', status: 'available', display_status: 'Available', storage_location: 'SEC1-L1-B1', photo_path: 'photo.jpg' }
const event = { id: 'loan1:Sign out', equipment_id: 'e1', equipment_code: 'KIT-1', equipment_name: 'Satellite kit', warehouse_id: 'QLD', loan_id: 'loan1', action: 'Sign out', collector_signed: true, photos: ['condition.jpg'] }
const UI = new Proxy({}, { get: (_, key) => key === 'useToast' ? () => () => {} : key })
const PATH = { EQUIPMENT_DETAIL: '/equipment/[id]', EQUIPMENT_ACTION: '/equipment/action', EQUIPMENT_HANDOVER: '/equipment/handover/[id]', EXPORT: '/export', SCAN: '/scan' }
const { source: loadSource } = require('./support/source.cjs')
function dependency(name) {
    if (name === 'feature/equipment/component/equipment-linked-import') return { EquipmentLinkedImport: 'EquipmentLinkedImport' }
    if (name === 'lib/type/equipment-handover') return { recordDate: value => value || '—' }
    if (name === 'feature/equipment/component/equipment-csv-import') return { EquipmentCsvImport: 'EquipmentCsvImport' }
    if (name === 'feature/equipment/service/equipment-csv') return { exportRegistryCsv: async () => {} }
    if (name === 'component/appearance-shortcut') return { AppearanceShortcut: 'AppearanceShortcut' }
    if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
    if (name === 'react/jsx-runtime') return require(name)
    if (name === 'react') return { useState: initial => {
      const i = cursor++
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial
      return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value }]
    } }
    if (name === 'react-native') return { Text: 'Text', View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView', useWindowDimensions: () => ({ width, height: 900 }) }
    if (name === 'expo-image') return { Image: 'Image' }
    if (name === 'expo-router') return { usePathname: () => '/equipment', useRouter: () => ({ push: value => push.push(value) }) }
    if (name === '@tanstack/react-query') return { useQueryClient: () => ({ invalidateQueries: async () => { refreshed++ } }) }
    if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 0, bottom: 34 }) }
    if (name === 'route/path') return { PATH }
    if (name === 'state/auth') return { useAuth: () => ({ user }), isRegionalManager: actor => ['manager', 'senior_drilling_manager'].includes(actor.role) }
    if (name === 'lib/api') return { fileUrl: value => 'private://' + value, api: async (url, options) => { request.push({ url, ...options }); return { id: 'created' } } }
    if (name === 'lib/hook') return { fmtDate: value => value || '—', useApi: url => {
      let data
      if (url?.startsWith('/equipment-record')) {
        recordUrl = url
        data = { items: [url.includes('view=handover') ? event : url.includes('view=loan') ? { ...kit, status: 'checked_out', tracker_status: 'Signed out', latest_record_number: '0001', latest_handover_id: 'event1', current_holder: 'Rig 05' } : kit], total: 51, page: 1, has_more: true }
      } else if (url?.startsWith('/bins')) data = [{ id: 'b1', code: 'SEC1-L1-B1' }]
      else if (url === '/feature-settings') data = { flags: { add_equipment: true } }
      else if (url) data = { type: ['Satellite communications'] }
      return { data, refetch: async () => {}, isLoading: false, isFetching: false, isError: false }
    } }
    if (name === 'component/date-field') return { DateField: 'Field' }
    if (name === 'component/ui') return UI
    if (name === 'design/theme') return { spacing: { sm: 8, md: 12, lg: 20 }, useTheme: () => ({ colors: {} }) }
    return undefined
}
const mockNames = ['feature/equipment/component/equipment-linked-import','lib/type/equipment-handover','feature/equipment/component/equipment-csv-import','feature/equipment/service/equipment-csv','react/jsx-runtime','react','react-native','expo-image','expo-router','@tanstack/react-query','react-native-safe-area-context','route/path','state/auth','lib/api','lib/hook','component/ui','design/theme']
const mocks = Object.fromEntries(mockNames.map(name => [name, dependency(name)]))
mocks["feature/draft/catalogue"] = { useCatalogueDraft: () => ({}), DraftControls: "DraftControls" }
mocks["util/storage"] = { storage: { getItem: async (_, fallback) => fallback, setItem: async () => {} } }
mocks.react.useEffect = () => {}
for (const name of ['term-editor','tab-strip']) mocks['component/' + name] = { [name === 'term-editor' ? 'TermEditor' : 'TabStrip']: name === 'term-editor' ? 'TermEditor' : 'TabStrip' }
for (const name of ['NicknameChip','SerialField','KitEditor','ProfileOption','MaintenanceStatus','ReferencePhoto','EquipmentLocation','EquipmentCreate']) {
  const file = name.replace(/[A-Z]/g, (letter, index) => (index ? '-' : '') + letter.toLowerCase())
  mocks['feature/equipment/component/' + file] = { [name]: name }
}
mocks['feature/equipment/service/print-label'] = { printEquipmentLabel: async () => {} }
mocks['feature/equipment/component/record-table'] = { RecordTable: ({ rows, columns }) => React.createElement(React.Fragment, null, rows.map(row => React.createElement('Card', { key: row.id, testID: 'equipment-record-' + row.id }, columns.map((column, index) => React.createElement(React.Fragment, { key: index }, column.render(row)))))) }
const chooser = loadSource('src/feature/equipment/component/register-columns.tsx', mocks)
// The workspace harness shares a single hook cursor. Exercise the child in isolation.
mocks['feature/equipment/component/register-columns'] = { ...chooser, RegisterColumns: 'RegisterColumns' }
const exported = loadSource('src/feature/equipment/screen/equipment-workspace.tsx', mocks)
function render(props = {}) { cursor = 0; return exported.EquipmentWorkspace(props) }
function all(tree) {
  if (Array.isArray(tree)) return tree.flatMap(all)
  if (!React.isValidElement(tree)) return []
  return [tree, ...all(typeof tree.type === 'function' ? tree.type(tree.props) : tree.props.children)]
}
function find(tree, type, predicate = () => true) {
  const element = all(tree).find(node => node.type === type && predicate(node.props))
  assert.ok(element, 'Missing ' + type)
  return element.props
}
async function main() {
  const setting = chooser.useRegisterColumns('a')
  assert.deepEqual(Array.from(chooser.registerColumns.filter(setting.visible).slice(0, 3), column => column.label),
    ['Kit ID', 'Equipment Name', 'Accessories'])
  assert.deepEqual(Array.from(setting.hidden), ['identifier', 'maintenance_status', 'next_due'])
  assert.equal(setting.visible({sortKey: 'identifier'}), false)
  assert.equal(setting.visible({id: 'next_due'}), false)
  assert.equal(setting.visible({sortKey: 'serial_number'}), true)
  function picker() {
    cursor = 0
    return chooser.RegisterColumns({setting})
  }
  find(picker(), 'Button', p => p.title === 'Columns').onPress()
  find(picker(), 'Button', p => p.title === 'Maintenance').onPress()
  assert.equal(find(picker(), 'Button', p => p.title === 'Maintenance').icon, 'checkbox-marked')
  find(picker(), 'Button', p => p.title === 'Reset to defaults').onPress()
  assert.equal(find(picker(), 'Button', p => p.title === 'Maintenance').icon, 'checkbox-blank-outline')
  state = []
  let tree = render()
  assert.ok(all(tree).some(node => node.props.testID === 'equipment-record-e1'))
  find(tree, 'Pressable', props => props.accessibilityRole === 'link').onPress()
  assert.equal(push.at(-1).pathname, PATH.EQUIPMENT_DETAIL)
  width = 390
  tree = render()
  assert.ok(all(tree).some(node => node.type === 'Card' && node.props.testID === 'equipment-record-e1'), 'Mobile must show equipment cards')
  assert.ok(!all(tree).some(node => node.props.testID === 'equipment-expanded-e1'), 'Mobile details must start collapsed')
  assert.ok(!all(tree).some(node => node.type === 'Button' && node.props.title === 'Sign out'), 'Actions belong inside expanded details')
  const beforeExpand = push.length
  find(tree, 'Pressable', props => props.testID === 'equipment-toggle-e1').onPress()
  tree = render()
  assert.equal(push.length, beforeExpand, 'Expanding must not navigate')
  assert.equal(find(tree, 'Pressable', props => props.testID === 'equipment-toggle-e1').accessibilityState.expanded, true)
  assert.ok(all(tree).some(node => node.props.testID === 'equipment-expanded-e1'))
  find(tree, 'Button', props => props.title === 'Sign out').onPress()
  assert.equal(push.at(-1).params.mode, 'checkout')
  assert.equal(push.at(-1).params.id, 'e1')
  find(tree, 'Pressable', props => props.testID === 'equipment-toggle-e1').onPress()
  tree = render()
  assert.ok(!all(tree).some(node => node.props.testID === 'equipment-expanded-e1'))

  find(tree, 'TabStrip', props => props.testIDPrefix === 'equipment-view').onChange('loan')
  tree = render()
  assert.equal(find(tree, 'Pressable', props => props.testID === 'equipment-toggle-e1').accessibilityState.expanded, false, 'Changing tables must not reuse expanded details')
  find(tree, 'Pressable', props => props.testID === 'equipment-toggle-e1').onPress()
  tree = render()
  find(tree, 'Pressable', props => props.accessibilityLabel === 'Open handover RN 0001').onPress()
  assert.equal(push.at(-1).pathname, PATH.EQUIPMENT_HANDOVER)
  assert.equal(push.at(-1).params.id, '0001', 'Tracker RN must open its exact handover')
  find(tree, 'TabStrip', props => props.testIDPrefix === 'equipment-view').onChange('handover')
  tree = render()
  find(tree, 'Pressable', props => props.testID === 'equipment-toggle-loan1:Sign out').onPress()
  tree = render()
  find(tree, 'Button', props => props.title === 'View history & evidence').onPress()
  assert.equal(push.at(-1).pathname, PATH.EQUIPMENT_HANDOVER, 'Log must open the exact handover record')
  assert.equal(push.at(-1).params.id, 'loan1:Sign out')
  event.notes = 'Historical allocation details with recorded provenance. '.repeat(80)
  width = 1440
  tree = render()
  assert.equal(find(tree, 'Body', props => props.children === event.notes).numberOfLines, 2, 'Long off-screen notes must not expand desktop rows')
  find(tree, 'Pressable', props => props.accessibilityLabel === 'Read full notes for handover RN legacy').onPress()
  assert.equal(push.at(-1).params.id, event.id, 'Truncated notes must open their complete record')
  width = 390
  tree = render()
  find(tree, 'Pressable', props => props.accessibilityLabel === 'Page 2 of 2').onPress()
  render()
  assert.ok(recordUrl.includes('page=2'))
  find(tree, 'Button', props => props.title === 'Files').onPress()
  tree = render()
  find(tree, 'Button', props => props.title === 'Export Excel').onPress()
  assert.equal(push.at(-1), PATH.EXPORT)
  find(tree, 'Button', props => props.title === 'Add equipment').onPress()
  tree = render()
  find(tree, 'EquipmentCreate').model.setDraft(current => ({ ...current, code: 'NEW-KIT', name: 'New satellite kit', serial_number: 'SERIAL-NEW', category: 'Satellite communications' }))
  tree = render()
  await find(tree, 'EquipmentCreate').model.save()
  assert.equal(request.at(-1).url, '/equipment')
  assert.equal(request.at(-1).body.serial_number, 'SERIAL-NEW')
  assert.equal(request.at(-1).body.code, 'NEW-KIT')
  assert.equal(refreshed, 1)
  assert.equal(push.at(-1).params.id, 'created')
  state = []; user = { role: 'senior_drilling_manager', warehouse_id: 'NSW' }
  tree = render({ initialFilter: 'overdue' })
  const warehouse = find(tree, 'ChipRow', props => props.testIDPrefix === 'equipment-warehouse')
  assert.equal(warehouse.options.length, 1)
  assert.equal(warehouse.options[0].value, 'NSW')
  assert.ok(recordUrl.includes('status=overdue') && recordUrl.includes('view=loan'))
  console.log('Equipment desktop/mobile views, manual actions, exact loan evidence, pagination, export and kit creation passed.')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
