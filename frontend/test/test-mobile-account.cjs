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
function load(file, native = false) {
  const output = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  const exported = {}
  const NativeTabs = Object.assign('NativeTabs', { Trigger: Object.assign('Trigger', { Icon: 'TabIcon', Label: 'TabLabel' }) })
  vm.runInNewContext(output, { exports: exported, require: name => {
    if (name === 'react') return { ...realReact, useState: value => [value, () => {}], useEffect() {}, useRef: value => ({ current: value }) }
    if (name === 'component/appearance-shortcut') return { AppearanceShortcut: 'AppearanceShortcut' }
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
    if (name === 'lib/hook') return { useApi: endpoint => ({ data: endpoint === '/account' ? { user: { ...user, active: true } } : [] }), fmtDate: () => '' }
    if (name === 'state/auth') return { useAuth: () => ({ user, ready: true }), roleLabel: role => role }
    if (name === 'route/path') return { PATH: {} }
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
  os = 'ios'
  assert.equal(collect(load('app/(tab)/_layout.tsx', true), 'Trigger').some(tab => tab.props.name === 'orders'), false)
  user.role = 'administrator_2'
  assert.equal(collect(load('app/(tab)/_layout.tsx', true), 'Trigger').some(tab => tab.props.name === 'orders'), true)
  console.log('Mobile profile layout, camera permission/upload and role-scoped iOS Orders navigation passed.')
}
run().catch(error => { console.error(error); process.exitCode = 1 })
