const assert = require('node:assert/strict')
const { test } = require('node:test')
const { source } = require('./support/source.cjs')

test('admin adds an ID type without leaving the draft', async () => {
  let role = 'manager', cursor, code, payload, refreshed
  const state = []
  const { AssetCode, AssetSetting } = source('src/component/asset-code.tsx', {
    'state/auth': { useAuth: () => ({ user: { role } }) },
    'lib/hook': { useApi: () => ({ data: { tool: { BIT: 'Bit' } }, refetch: async () => { refreshed = true } }) },
    'lib/api': { api: async (path, opts) => { payload = opts.body } },
    'react-native': { View: 'View' },
    'component/ui': { useToast: () => () => {}, Button: 'Button', Field: 'Field' },
    'component/generated-code-field': {},
    react: { useState(initial) {
      const i = cursor++
      if (!(i in state)) state[i] = initial
      return [state[i], value => { state[i] = value }]
    } },
  })
  function render() {
    cursor = 0
    const nodes = []
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit)
      if (!node?.props) return
      nodes.push(node.props)
      visit(node.type === AssetSetting ? AssetSetting(node.props) : node.props.children)
    }
    visit(AssetCode({ name: 'Winch', value: code || '', onChangeText: v => { code = v } }))
    return text => nodes.find(p => p.title === text || p.label === text)
  }
  assert.equal(render()('Add ID type'), undefined)
  role = 'admin'
  render()('Add ID type').onPress()
  render()('Description').onChangeText('Winch')
  render()('Type · three letters').onChangeText('bit')
  assert.ok(render()('Add and select type').disabled)
  render()('Type · three letters').onChangeText('wnc')
  await render()('Add and select type').onPress()
  assert.equal(payload.kind, 'equipment')
  assert.equal(payload.token, 'WNC')
  assert.ok(refreshed)
  assert.equal(code, 'EQ-WNC-')
})
