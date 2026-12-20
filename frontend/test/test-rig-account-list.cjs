const assert = require("node:assert/strict"),
  React = require("react")
const { source } = require("./support/source.cjs")
const { selectRigAccount } = source("src/feature/rig/model/account-list.ts")
const rigs = [
  {
    id: "10",
    number: "LGN010",
    warehouse_id: "QLD",
    classification: "sonic",
    base_area: "Brisbane",
    nicknames: ["Blue rig"],
  },
  {
    id: "2",
    number: "RIG-02",
    warehouse_id: "NSW",
    classification: "geotechnical",
    base_area: "Sydney",
  },
  { id: "21", number: "21", warehouse_id: "QLD" },
]
const select = (
  search = "",
  warehouse = "",
  classification = "all",
  sort = { key: "number", direction: "asc" },
) => selectRigAccount(rigs, search, warehouse, classification, sort)
assert.deepEqual(
  Array.from(select(), (r) => r.id),
  ["2", "10", "21"],
)
assert.equal(select("r21")[0].id, "21")
assert.equal(select("RIG-10")[0].id, "10")
assert.equal(select("blue")[0].id, "10")
assert.equal(select("sydney")[0].id, "2")
assert.deepEqual(
  Array.from(select("", "QLD", "sonic"), (r) => r.id),
  ["10"],
)
assert.deepEqual(
  Array.from(select("", "", ""), (r) => r.id),
  ["21"],
)
assert.equal(select("missing").length, 0)
assert.deepEqual(
  Array.from(select("", "", "all", { key: "number", direction: "desc" }), (r) => r.id),
  ["21", "10", "2"],
)
assert.deepEqual(
  rigs.map((r) => r.id),
  ["10", "2", "21"],
  "Sorting must not mutate API records",
)
let opened, changed
const { RigAccountTable } = source("src/feature/rig/component/account-table.tsx", {
  "react-native": { View: "View" },
  "component/ui": { Body: "Body", Button: "Button" },
  "feature/equipment/component/record-table": { RecordTable: "RecordTable" },
  "design/theme": { useTheme: () => ({ colors: {} }) },
})
const table = RigAccountTable({
  rigs: select(),
  sort: { key: "number", direction: "asc" },
  onSort: (value) => (changed = value),
  onOpen: (rig) => (opened = rig.id),
  maxHeight: 400,
}).props
assert.equal(table.label, "Rig accounts")
table.onSort({ key: "base_area", direction: "desc" })
assert.equal(changed.key, "base_area")
table.columns
  .find((c) => c.label === "Rig")
  .render(rigs[0])
  .props.onPress()
assert.equal(opened, "10")
table.columns
  .find((c) => c.label === "Action")
  .render(rigs[1])
  .props.onPress()
assert.equal(opened, "2")
assert.equal(table.columns.filter((c) => c.sortKey).length, 5)
console.log(
  "Rig directory natural sorting, R21/name search, scoped filters, missing classification and account links passed.",
)
