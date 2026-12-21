const assert = require("node:assert/strict"),
  React = require("react")
const { source } = require("./support/source.cjs")
const { holdingRows, holdingsHtml } = source("src/feature/tool/model/holdings.ts")
const data = {
  tool_id: "t",
  name: "<script>alert(1)</script>",
  code: "T&1",
  unit: "m",
  warehouse_id: "QLD",
  recorded: true,
  warehouse_quantity: 5,
  rig_quantity: 9,
  total_quantity: 14,
  rigs: [
    { rig_id: "r21", rig_number: "LGN021", quantity: 2 },
    { rig_id: "r9", rig_number: "RIG-09", quantity: 3 },
  ],
  restricted_quantity: 3,
  unlinked_quantity: 1,
  recorded_at: "2026-12-22T00:00:00Z",
}
const rows = holdingRows(data)
assert.deepEqual(
  Array.from(rows, (row) => row.label),
  ["QLD warehouse", "RIG-09", "RIG-21", "Other rigs (restricted)", "Unlinked rig holding"],
)
assert.equal(
  rows.reduce((sum, row) => sum + row.quantity, 0),
  14,
)
const html = holdingsHtml(data)
assert.ok(html.includes("&lt;script&gt;"))
assert.ok(!html.includes("<script>"))
assert.ok(html.includes("14 m"))
assert.ok(html.includes("thead{display:table-header-group}"))
assert.deepEqual(
  data.rigs.map((rig) => rig.rig_id),
  ["r21", "r9"],
)
let state = [],
  cursor = 0,
  requests = [],
  printed = []
const mocks = {
  react: {
    useState(initial) {
      const i = cursor++
      if (!(i in state)) state[i] = initial
      return [state[i], (value) => (state[i] = value)]
    },
  },
  "react-native": { View: "View", Pressable: "Pressable" },
  "component/ui": new Proxy({}, { get: (_, name) => name }),
  "lib/hook": {
    fmtDate: (value) => value,
    useApi: (path) => {
      requests.push(path)
      return { data, isLoading: false, isError: false, isFetching: false }
    },
  },
  "feature/tool/service/print-holdings": { printHoldings: async (value) => printed.push(value) },
}
function nodes(tree) {
  return Array.isArray(tree)
    ? tree.flatMap(nodes)
    : React.isValidElement(tree)
      ? [tree, ...nodes(tree.props.children)]
      : []
}
const { TotalOwned } = source("src/feature/tool/component/total-owned.tsx", mocks)
function render() {
  cursor = 0
  return nodes(
    TotalOwned({
      id: "t",
      name: "Shovel",
      quantity: 14,
      unit: "m",
      recorded: true,
      warehouse: "QLD",
    }),
  )
}
let tree = render()
assert.equal(requests.length, 0)
assert.equal(
  tree.some((node) => node.type === "Sheet"),
  false,
)
tree.find((node) => node.props.testID === "tool-total-t").props.onPress()
tree = render()
assert.ok(tree.some((node) => node.type === "Sheet"))
const { HoldingDetails } = source("src/feature/tool/component/holding-details.tsx", mocks)
state = []
cursor = 0
tree = nodes(HoldingDetails({ id: "t", warehouse: "QLD" }))
assert.equal(requests[0], "/tools/t/holdings?warehouse_id=QLD")
;(async () => {
  await tree.find((node) => node.props.testID === "tool-holdings-print").props.onPress()
  assert.equal(printed[0].total_quantity, 14)
  console.log(
    "Holdings reconciliation, friendly rig order, lazy report opening, escaped print output and print action passed.",
  )
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
