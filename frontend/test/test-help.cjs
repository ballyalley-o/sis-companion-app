const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const path = require('node:path')
const result = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/lib/tool/help.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } })
const tool = {}
new Function('exports', result.outputText)(tool)
for (const [route, expected] of Object.entries({
 '/(tab)/tool': 'tool', '/tool': 'tool',
 '/(tab)/stock': 'stock-setup', '/equipment/handover/123': 'equipment',
 '/order/123': 'order', '/warehouse-layout': 'warehouse-map', '/bin/123': 'warehouse-map',
 '/account/password': 'workspace', '/rig-account/123': 'workspace', '/setting': 'workspace',
 '/request/new': 'stock-request', '/request/123': 'approval', '/receive': 'receiving',
 '/trips/new': 'calendar', '/users': 'role', '/inventory-enquiry': 'stock-setup', '/': 'start',
})) assert.equal(tool.helpTopic(route), expected, route)
assert.equal(tool.helpUrl('http://127.0.0.1:8090/start/', 'equipment'), 'http://127.0.0.1:8090/equipment/')
assert.equal(tool.helpUrl('https://docs.example.com/start/?session=private#old', 'order'), 'https://docs.example.com/order/')
for (const url of [undefined, '', 'javascript:alert(1)', 'http://docs.example.com', 'https://user:secret@docs.example.com', 'bad-url']) assert.equal(tool.helpUrl(url, 'start'), null)
assert.equal(tool.helpUrl('https://docs.example.com', '../other'), null)
console.log('Screen topics, deployment/local guide URLs, unsafe URL rejection and query stripping passed.')

const vm = require('node:vm')
const React = require('react')
let base = 'http://127.0.0.1:8090/start/'
let currentPath = '/equipment/kit-123'
const opened = []
const component = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/component/help-link.tsx'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
 exports: component,
 require: name => {
  if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
  if (name === 'react/jsx-runtime') return require(name)
  if (name === 'react-native') return { Pressable: 'Pressable', Linking: { openURL: url => { opened.push(url); return Promise.resolve() } }, Alert: { alert() {} } }
  if (name === 'expo-router') return { usePathname: () => currentPath }
  if (name === '@react-native-vector-icons/material-design-icons') return { MaterialDesignIcons: 'Icon' }
  if (name === 'config/global.config') return { GLOBAL: { get DOCUMENTATION_URL() { return base } } }
  if (name === 'design/theme') return { useDensity: () => ({action: 44, icon: 21}), useTheme: () => ({ colors: {} }) }
  if (name === 'lib/tool/help') return tool
  throw Error(name)
 },
})
let link = component.HelpLink()
assert.ok(React.isValidElement(link))
assert.equal(link.props.accessibilityRole, 'link')
link.props.onPress()
assert.deepEqual(opened, ['http://127.0.0.1:8090/equipment/'])
base = undefined
assert.equal(component.HelpLink(), null)
console.log('Context help opens the matching guide; unset configuration hides the control.')
