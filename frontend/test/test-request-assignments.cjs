const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const React = require('react')
function compile(file, dependencies) {
  const exports = {}
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports, require: dependencies })
  return exports
}
const auth = compile('src/state/auth.tsx', name => name === 'react' ? React : name==='config/warehouse' ? require('./support/source.cjs').source('src/config/warehouse.ts') : {})
for (const role of ['manager', 'senior_drilling_manager', 'admin', 'administrator_2', 'general_manager', 'fitter', 'maintenance_manager']) {
  const fields = auth.assignmentFields(role, ['r1', 'r2'])
  assert.equal(fields.rig_ids.length, 0)
  assert.equal(fields.rig_id, null)
  assert.equal(fields.department, ['fitter','maintenance_manager'].includes(role) ? 'Maintenance' : null)
}
assert.equal(auth.assignmentFields('driller', ['r1', 'r2']).rig_ids.length, 1)
assert.equal(auth.assignmentFields('senior_driller', ['r1', 'r2', 'r1']).rig_ids.length, 2)
assert.equal(auth.assignmentFields('senior_driller', ['r1', 'r2']).rig_id, null)
assert.equal(auth.isStaff({ role: 'senior_driller' }), false)
assert.equal(auth.isStaff({ role: 'fitter' }), false)
assert.equal(auth.requestAssignmentLabel({ department: 'SIS', assignment_type: 'department' }), 'SIS')
assert.equal(auth.requestAssignmentLabel({ rig_number: 'R01' }), 'Rig R01')
function nodes(node, type, result = []) {
  if (Array.isArray(node)) node.forEach(n => nodes(n, type, result))
  else if (node?.props) { if (node.type === type) result.push(node); nodes(typeof node.type === 'function' ? node.type(node.props) : node.props.children, type, result) }
  return result
}
async function scenario(role, options, expectedType, desiredRig) {
  let states = [], cursor = 0, effects = [], posted
  const user = { id: 'u1', name: 'Person', role, warehouse_id: 'QLD' }
  const ui = new Proxy({}, { get: (_, key) => key === 'useToast' ? () => () => {} : key })
  const module = compile('app/request/new.tsx', name => {
    if (name === 'react') return { ...React, useState(initial) { const index = cursor++; if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial; return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value }] }, useMemo: fn => fn(), useRef: value => ({ current: value }), useEffect: fn => effects.push(fn) }
    if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
    if (name === 'react/jsx-runtime') return require(name)
    if (name === 'react-native') return { View: 'View', Pressable: 'Pressable' }
    if (name === 'state/auth') return { ...auth, useAuth: () => ({ user }) }
    if (name === 'lib/feature') return { useFeatures: () => ({ enabled: () => false }) }
    if (name === 'route/path') return { PATH: {} }
    if (name === 'expo-router') return { useRouter: () => ({ replace() {} }), useLocalSearchParams: () => ({ bin_id: 'b1', product_id: 'p1' }) }
    if (name === '@tanstack/react-query') return { useQueryClient: () => ({ invalidateQueries() {} }) }
    if (name === 'react-native-keyboard-controller') return { KeyboardAwareScrollView: 'ScrollView', KeyboardStickyView: 'Sticky' }
    if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ bottom: 0 }) }
    if (name === 'component/ui') return ui
    if (name === 'component/date-field') return { DateField: 'Field' }
    if (name === 'component/suggest') return { CommonItems: 'CommonItems', DidYouMean: 'DidYouMean' }
    if (name === 'design/theme') return { makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }), spacing: {}, radius: {} }
    if (name === 'lib/hook') return { useApi: endpoint => ({ data: endpoint?.startsWith('/request-options?warehouse_id=QLD') ? options : [], isLoading: false, isError: false }) }
    if (name === 'lib/api') return { uid: () => 'ref', api: async (endpoint, request) => {
      if (endpoint.startsWith('/bins/')) return { id: 'b1', code: 'BIN', items: [{ product_id: 'p1', qty: 5 }] }
      posted = request.body; return { id: 'req', number: 'REQ1' }
    } }
    if(name==='feature/request/component/request-total')return {RequestTotal:'RequestTotal'}
    if(name==='feature/rig/model/label')return require('./support/source.cjs').source('src/feature/rig/model/label.ts')
    if(name==='feature/request/model/draft')return require('./support/source.cjs').source('src/feature/request/model/draft.ts')
    if(name==='feature/request/component/selected-product-list')return {SelectedProductList:'SelectedProductList'}
    if(name==='feature/request/component/rig-picker')return {RigPicker:props=>React.createElement('ChipRow',{testIDPrefix:'request-rig',...props})}
    throw Error(name)
  })
  function render() { cursor = 0; effects = []; const tree = module.default(); return tree }
  let tree = render(); effects.forEach(fn => fn()); await Promise.resolve(); tree = render()
  if (desiredRig) { nodes(tree, 'ChipRow').find(n => n.props.testIDPrefix === 'request-rig').props.onChange(desiredRig); tree = render() }
  const person = nodes(tree, 'ChipRow').find(n => n.props.testIDPrefix === 'request-driller'); person.props.onChange('Person'); tree = render()
  if (expectedType === 'department' && options.rigs.length) {
    nodes(tree, 'ChipRow').find(n => n.props.testIDPrefix === 'request-assignment-type').props.onChange('department'); tree = render()
    nodes(tree, 'ChipRow').find(n => n.props.testIDPrefix === 'request-department').props.onChange('SIS'); tree = render()
  }
  for (const type of ['take', 'return']) {
    nodes(tree, 'Pressable').find(n => n.props.testID === `request-type-${type}`).props.onPress(); tree = render()
    const button = nodes(tree, 'Button').find(n => n.props.testID === 'request-submit-button')
    assert.equal(button.props.disabled, false, `${role} can submit`)
    await button.props.onPress()
    assert.equal(posted.type, type)
    assert.equal(posted.assignment_type, expectedType)
    assert.equal(posted.driller_name, 'Person')
    if (expectedType === 'department') { assert.equal(posted.department, ['fitter','maintenance_manager'].includes(role) ? 'Maintenance' : 'SIS'); assert.equal(posted.rig_id, null); assert.equal(posted.rig_number, '') }
    else { assert.equal(posted.rig_id, desiredRig || 'r1'); assert.equal(posted.department, null); assert.ok(posted.rig_number) }
  }
}
const maint = {role:'maintenance_manager',warehouse_id:'QLD'}
assert.equal(auth.accountRoles.filter(role=>role==='senior_driller').length,1)
assert.equal(auth.accountRoles.filter(role=>role==='maintenance_manager').length,1)
assert.equal(auth.isStaff(maint),false)
assert.equal(auth.canReviewRequest(maint,{warehouse_id:'QLD',department:'Maintenance'}),true)
assert.equal(auth.canReviewRequest(maint,{warehouse_id:'NSW',department:'Maintenance'}),false)
assert.equal(auth.canReviewRequest(maint,{warehouse_id:'QLD',department:'SIS'}),false)
const rig = { id: 'r1', number: 'R01', warehouse_id: 'QLD' }
;(async () => {
  await scenario('driller', { rigs: [rig], departments: [], can_choose_department: false }, 'rig')
  await scenario('senior_driller', { rigs: [rig, { ...rig, id: 'r2', number: 'R02' }], departments: [], can_choose_department: false }, 'rig', 'r2')
  await scenario('maintenance_manager', { rigs: [], departments: ['Maintenance'], can_choose_department: true }, 'department')
  await scenario('fitter', { rigs: [], departments: ['Maintenance'], can_choose_department: false }, 'department')
  for (const role of ['manager', 'senior_drilling_manager', 'general_manager', 'administrator_2', 'admin']) await scenario(role, { rigs: [rig], departments: ['Maintenance', 'SIS', 'Legion', 'Other'], can_choose_department: true }, 'department')
  console.log('Assignment normalization, field-role permissions, legacy labels and take/return payloads for all nine roles passed.')
})().catch(error => { console.error(error); process.exitCode = 1 })
