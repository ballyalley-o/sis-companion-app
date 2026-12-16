const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const realReact = require('react')
const ui = new Proxy({}, { get: (_, name) => name === 'useToast' ? () => () => {} : name })
let granted = true
let captured = 0
let uploaded = 0
let selected = 0
let os = "ios"
const picker = {
  requestCameraPermissionsAsync: async () => ({ granted }),
  requestMediaLibraryPermissionsAsync: async () => { throw new Error('Photo selection must launch without a permission preflight') },
  launchCameraAsync: async () => { captured++; return { canceled: false, assets: [{ uri: 'file:///photo.jpg' }] } },
  launchImageLibraryAsync: async () => { selected++; return { canceled: false, assets: [{ uri: 'file:///photo.heic' }] } },
}
const user = { id: 'user', role: 'driller', name: 'Driller' }
const assignedRigs = [{ id: 'r1', number: 'R01' }, { id: 'r2', number: 'R02' }]
function load(file, native = false) {
  const output = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  const exported = {}
  const NativeTabs = Object.assign('NativeTabs', { Trigger: Object.assign('Trigger', { Icon: 'TabIcon', Label: 'TabLabel' }) })
  vm.runInNewContext(output, { exports: exported, require: name => {
    if (name === 'react') return { ...realReact, useState: value => [value, () => {}], useEffect() {}, useRef: value => ({ current: value }) }
    if (name === 'component/appearance-shortcut') return { AppearanceShortcut: 'AppearanceShortcut' }
    if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
    if (name === 'react/jsx-runtime') return require(name)
    if (name === 'react-native') return { Platform: { OS: os }, View: 'View', ScrollView: 'ScrollView', useWindowDimensions: () => ({ width: 320 }) }
    if (name === 'expo-image') return { Image: 'Image' }
    if (name === 'expo-image-picker') return picker
    if (name === 'expo-image-manipulator') return { SaveFormat: { JPEG: 'jpeg' }, manipulateAsync: async (_, __, option) => { assert.equal(option.format, 'jpeg'); return { uri: 'file:///converted.jpg' } } }
    if (name === 'expo-router') return { useRouter: () => ({ push() {} }) }
    if (name === 'expo-router/unstable-native-tabs') return { NativeTabs }
    if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 0, bottom: 34 }) }
    if (name === '@tanstack/react-query') return { useQueryClient: () => ({}) }
    if (name === 'lib/api') return { uploadPhoto: async uri => { assert.equal(uri, 'file:///converted.jpg'); uploaded++; return 'profile.jpg' } }
    if (name === 'lib/hook') return { useApi: endpoint => ({ data: endpoint === '/account' ? { user: { ...user, active: true }, rigs: user.role === "senior_driller" ? assignedRigs : [] } : [] }), fmtDate: () => '' }
    if (name === 'state/auth') return { useAuth: () => ({ user, ready: true }), roleLabel: role => role, isStaff: account => Boolean(account && ['manager','senior_drilling_manager','general_manager','administrator_2','admin'].includes(account.role)), hasMaintenanceDepartment: role => ["fitter", "maintenance_manager"].includes(role), hasPersonalRigs: role => ["driller", "senior_driller"].includes(role), accountRoles: [], assignmentFields: () => ({}) }
    if (name === 'route/path') return { PATH: {} }
    if (name === 'component/date-field') return { DateField: 'Field' }
    if (name === 'component/ui') return ui
    if (name === 'component/microsoft-sign-in') return { MicrosoftConnect: 'MicrosoftConnect' }
    if (name === 'component/version-info') return { VersionInfo: 'VersionInfo' }
    if (name === 'util/storage') return { storage: {} }
    if (name === 'config/navigation') return { usesNativeTab: native }
    if (name === 'design/theme') return { makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }), spacing: { sm: 8, lg: 16, xl: 24, xxl: 32 }, radius: {}, fonts: {} }
    throw new Error(`Unexpected dependency: ${name}`)
  } })
  return exported.default()
}
function collect(node, type, result = []) {
  if (Array.isArray(node)) node.forEach(child => collect(child, type, result))
  else if (node?.props) { if (String(node.type) === type) result.push(node); collect(node.props.children, type, result) }
  return result
}
async function run() {
  const account = load('app/account/index.tsx')
  assert.equal(collect(account, 'Card')[0].props.style.flex, undefined, 'portrait profile must retain its content height')
  const capture = collect(account, 'Button').find(button => button.props.title === 'Take photo')
  assert.ok(capture, 'native account offers camera capture')
  await capture.props.onPress()
  assert.equal(captured, 1)
  assert.equal(uploaded, 1)
  granted = false
  await capture.props.onPress()
  assert.equal(captured, 1, 'denied permission must not open camera')
  assert.equal(uploaded, 1, 'denied permission must not upload')
  os = 'web'
  const browserAccount = load('app/account/index.tsx')
  await collect(browserAccount, 'Button').find(button => button.props.title === 'Upload photo').props.onPress()
  assert.equal(selected, 1, 'browser picker launches without a permission preflight')
  assert.equal(uploaded, 2)
  await collect(browserAccount, 'Button').find(button => button.props.title === 'Take photo').props.onPress()
  assert.equal(captured, 2, 'browser capture does not request native permissions')
  for (const role of ['manager', 'senior_drilling_manager', 'general_manager', 'administrator_2', 'admin']) {
    user.role = role
    const managerAccount = load('app/account/index.tsx')
    assert.equal(collect(managerAccount, 'H3').some(n => ['My rig', 'My rigs', 'Department'].includes(n.props.children)), false, `${role} has no personal affiliation`)
    assert.ok(collect(managerAccount, 'Button').some(n => n.props.title === 'View rig accounts'))
  }
  user.role = 'senior_driller'
  const seniorAccount = load('app/account/index.tsx')
  assert.equal(collect(seniorAccount, 'Button').filter(n => n.props.title === 'View rig account').length, 2, 'senior driller sees all assigned rigs')
  user.role = 'maintenance_manager'
  const maintenanceAccount = load('app/account/index.tsx')
  assert.ok(collect(maintenanceAccount, 'Body').some(n => n.props.children === 'Maintenance'))
  assert.equal(collect(maintenanceAccount, 'Button').some(n => n.props.title === 'View rig accounts'), false)
  user.role = 'fitter'
  const fitterAccount = load('app/account/index.tsx')
  assert.ok(collect(fitterAccount, 'H3').some(n => n.props.children === 'Department'))
  assert.ok(collect(fitterAccount, 'Body').some(n => n.props.children === 'Maintenance'))
  assert.equal(collect(fitterAccount, 'Button').some(n => n.props.title === 'View rig account'), false)
  os = 'ios'
  for (const role of ['driller', 'senior_driller', 'fitter', 'maintenance_manager']) {
    user.role = role
    assert.equal(collect(load('app/(tab)/_layout.tsx', true), 'Trigger').some(tab => tab.props.name === 'orders'), false, `${role} does not see staff Orders`)
  }
  user.role = 'administrator_2'
  assert.equal(collect(load('app/(tab)/_layout.tsx', true), 'Trigger').some(tab => tab.props.name === 'orders'), true)
  console.log('Mobile profile layout, camera permission/upload and role-scoped iOS Orders navigation passed.')
}
run().catch(error => { console.error(error); process.exitCode = 1 })
