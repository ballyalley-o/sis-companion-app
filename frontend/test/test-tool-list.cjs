const assert = require("node:assert/strict"),
  React = require("react")
const { source } = require("./support/source.cjs")
const model = source("src/feature/rig/model/tool-list.ts")
const tools = [
  {
    tool_id: "a",
    name: "Shovel",
    code: "A",
    unit: "ea",
    available_quantity: 5,
    rig_quantity: 0,
    locations: [{ bin_id: "b", bin_code: "SEC4-L1-B06", active: true, available_quantity: 5 }],
  },
  {
    tool_id: "m",
    name: "Auger",
    code: "M",
    unit: "m",
    available_quantity: 10,
    rig_quantity: 0,
    locations: [{ bin_id: "b", bin_code: "SEC4-L1-B06", active: true, available_quantity: 10 }],
  },
]
assert.equal(model.draftTool(tools[0], "warehouse").bin_id, "b")
assert.equal(
  model.draftTool(tools[0], "existing").quantity,
  "",
  "A whole-catalogue selection must not invent counts",
)
let rows = [
  { ...model.draftTool(tools[0], "existing"), quantity: "2" },
  { ...model.draftTool(tools[1], "warehouse"), quantity: "3.5" },
]
let list = model.toolList(rows, tools, "Verified counts")
assert.equal(list.valid, true)
assert.equal(list.totals.ea, 2)
assert.equal(list.totals.m, 3.5)
assert.equal(list.items[0].bin_id, "")
assert.equal(list.items[1].bin_id, "b")
assert.equal(
  model.toolList([{ ...rows[1], quantity: "11" }], tools, "Verified counts").valid,
  false,
)
assert.equal(model.toolList([rows[0], rows[0]], tools, "Verified counts").valid, false)
assert.equal(model.toolList([{ ...rows[0], quantity: "" }], tools, "Verified counts").valid, false)
let state = [],
  cursor = 0,
  calls = [],
  width = 1440,
  fail = true,
  partial = true
const hooks = {
  useState(initial) {
    const i = cursor++
    if (!(i in state)) state[i] = initial
    return [state[i], (value) => (state[i] = typeof value === "function" ? value(state[i]) : value)]
  },
}
const ui = new Proxy({}, { get: (_, name) => name })
const { ToolListEditor } = source("src/feature/rig/component/tool-list-editor.tsx", {
  react: hooks,
  "react-native": { View: "View", useWindowDimensions: () => ({ width }) },
  "expo-crypto": { randomUUID: () => "stable-batch-reference" },
  "@tanstack/react-query": { useQueryClient: () => ({ invalidateQueries: async () => {} }) },
  "component/ui": ui,
  "feature/equipment/component/record-table": { RecordTable: "RecordTable" },
  "lib/api": {
    api: async (path, options) => {
      calls.push({ path, ...options })
      if (fail) {
        fail = false
        throw Error("Response interrupted")
      }
      if (partial) {
        partial = false
        return {
          all_saved: false,
          items: [
            { index: 0, status: "saved" },
            { index: 1, status: "failed", error: "Shortage" },
          ],
        }
      }
      return {
        all_saved: true,
        items: [
          { index: 0, status: "saved" },
          { index: 1, status: "saved" },
        ],
      }
    },
  },
})
function nodes(tree) {
  return Array.isArray(tree)
    ? tree.flatMap(nodes)
    : React.isValidElement(tree)
      ? [tree, ...nodes(tree.props.children)]
      : []
}
function render() {
  cursor = 0
  return nodes(ToolListEditor({ rigId: "r21", tools }))
}
const id = (tree, id) => tree.find((node) => node.props.testID === id)?.props
;(async () => {
  let tree = render()
  id(tree, "rig-tool-list-open").onPress()
  tree = render()
  id(tree, "tool-list-add-all").onPress()
  tree = render()
  assert.equal(id(tree, "tool-list-review").disabled, true)
  let table = tree.find((node) => node.type === "RecordTable").props
  for (const row of table.rows) {
    const content = nodes(table.columns.find((col) => col.label === "Quantity").render(row))
    id(content, `tool-list-quantity-${row.tool_id}`).onChangeText(row.tool_id === "a" ? "2" : "3.5")
  }
  id(tree, "tool-list-note").onChangeText("Verified complete")
  tree = render()
  assert.equal(id(tree, "tool-list-review").disabled, false)
  id(tree, "tool-list-review").onPress()
  assert.equal(calls.length, 0)
  tree = render()
  await id(tree, "tool-list-confirm").onPress()
  tree = render()
  await id(tree, "tool-list-confirm").onPress()
  tools[0].available_quantity = 0
  tree = render()
  await id(tree, "tool-list-confirm").onPress()
  assert.deepEqual(calls[0], calls[1])
  assert.deepEqual(calls[1], calls[2])
  assert.equal(calls[0].body.items.length, 2)
  assert.ok(calls[0].body.items.every((item) => item.source === "existing"))
  assert.ok(id(render(), "tool-list-done"))
  console.log(
    "Multi-tool draft review, all-matching selection, mixed units, shortage validation and immutable partial/network retry passed.",
  )
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
