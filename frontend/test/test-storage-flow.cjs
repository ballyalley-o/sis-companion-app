const assert = require("node:assert/strict")
const React = require("react")
const { source } = require("./support/source.cjs")
let state = [],
  cursor = 0,
  requests = [],
  writes = [],
  changed
const ui = new Proxy({}, { get: (_, key) => key })
const react = {
  useState(initial) {
    const i = cursor++
    if (!(i in state)) state[i] = initial
    return [state[i], (value) => (state[i] = value)]
  },
}
function nodes(node) {
  return Array.isArray(node)
    ? node.flatMap(nodes)
    : React.isValidElement(node)
      ? [
          node,
          ...nodes(typeof node.type === "function" ? node.type(node.props) : node.props.children),
        ]
      : []
}
const bins = [
  { id: "a", code: "SEC1-L1-B01", area: "Operations", content_count: 1 },
  { id: "b", code: "SEC1-L1-B02", area: "Operations", content_count: 0 },
]
const { ReturnBin } = source("src/feature/request/component/return-bin.tsx", {
  react,
  "react-native": {View: "View"},
  "feature/warehouse/component/bin-editor": {BinEditor: "BinEditor"},
  "component/ui": ui,
  "lib/hook": {
    useApi: (url) => {
      requests.push(url)
      return {
        data: url?.startsWith("/products") ? { locations: [{ bin_id: "b", qty: 8 }] } : bins,
        isLoading: false,
        isError: false,
      }
    },
  },
})
const lines = [
  {
    product_id: "p",
    sku: "SKU",
    name: "Product",
    unit: "ea",
    bin_id: "a",
    bin_code: bins[0].code,
    qty: 3,
    avail: 1,
  },
]
const render = () => {
  cursor = 0
  requests = []
  return nodes(
    ReturnBin({ line: lines[0], lines, warehouse: "QLD", onChange: (value) => (changed = value) }),
  )
}
let tree = render()
assert(
  requests.every((url) => url === null),
  "Return bins fetch only after opening the optional control",
)
tree.find((n) => n.props.testID === "return-bin-open-SKU").props.onPress()
tree = render()
tree.find((n) => n.props.testID === "return-bin-b").props.onPress()
tree = render()
tree.find((n) => n.props.title === "Keep current bin").props.onPress()
assert.equal(changed, undefined, "Cancel must not change the request")
tree = render()
tree.find((n) => n.props.testID === "return-bin-open-SKU").props.onPress()
tree = render()
tree.find((n) => n.props.testID === "return-bin-b").props.onPress()
tree = render()
tree.find((n) => n.props.testID === "return-bin-save").props.onPress()
assert.equal(changed[0].bin_id, "b")
assert.equal(changed[0].qty, 3)
assert.equal(changed[0].avail, 8)
state = []
let storageRole = "manager"
const { StorageEditor } = source("src/feature/storage/component/storage-editor.tsx", {
  react,
  "react-native": {View: "View"},
  "feature/warehouse/component/bin-editor": {BinEditor: "BinEditor"},
  "component/ui": {
    ...ui,
    Body: "Body",
    Button: "Button",
    ChipRow: "ChipRow",
    ErrorState: "ErrorState",
    Field: "Field",
    H3: "H3",
    Label: "Label",
    Loading: "Loading",
    Sheet: "Sheet",
    useToast: () => () => {},
  },
  "@tanstack/react-query": { useQueryClient: () => ({ invalidateQueries: async () => {} }) },
  "lib/api": { api: async (path, options) => writes.push({ path, ...options }) },
  "state/auth": { useAuth: () => ({ user: { role: storageRole } }) },
  "component/term-editor": { TermEditor: "TermEditor" },
  "feature/equipment/component/reference-photo": { ReferencePhoto: "ReferencePhoto" },
  "feature/storage/component/storage-assignment": { StorageAssignment: "StorageAssignment" },
  "feature/warehouse/component/bin-nickname": { BinNickname: "BinNickname" },
})
const allLocations = [
  { id: "other", code: "SEC4-L1-B06", area: "Consumables", active: true, content_count: 0 },
  { id: "yard", code: "YARD-P01", area: "Yard", active: true, content_count: 0 },
  { id: "container", code: "GPC07-L1-B01", active: true, content_count: 0 },
  { id: "room", code: "STOREROOM-SHELF", active: true, content_count: 0 },
  { id: "busy", code: "SEC2-L1-B01", area: "Consumables", active: true, content_count: 2 },
  { id: "inactive", code: "C10", active: false, content_count: 0 },
]
function allStorage() {
  cursor = 0
  return nodes(
    StorageEditor({
      plan: {},
      warehouse: "QLD",
      rigId: "r21",
      bins: { data: allLocations, isLoading: false, isError: false, error: null, refetch() {} },
      close() {},
    }),
  )
}
let allTree = allStorage()
for (const id of ["other", "yard", "container", "room"])
  assert.equal(
    allTree.find((node) => node.props.testID === `storage-destination-${id}`).props.disabled,
    false,
  )
assert.equal(
  allTree.find((node) => node.props.testID === "storage-destination-busy").props.disabled,
  true,
)
assert.equal(
  allTree.some((node) => node.props.testID === "storage-destination-inactive"),
  false,
)
allTree.find((node) => node.props.testID === "storage-bin-search").props.onChangeText("GPC07")
allTree = allStorage()
assert.ok(allTree.some((node) => node.props.testID === "storage-destination-container"))
assert.equal(
  allTree.some((node) => node.props.testID === "storage-destination-other"),
  false,
)
state = []
const record = {
  id: "pallet",
  reference: "TOOLS-01",
  warehouse_id: "QLD",
  bin_id: "a",
  bin_code: bins[0].code,
  status: "stored",
  version: 4,
}
const edit = () => {
  cursor = 0
  return nodes(
    StorageEditor({
      plan: { record, destination: "b", action: "move" },
      warehouse: "QLD",
      bins: { data: bins, isLoading: false, isError: false, error: null, refetch() {} },
      close() {},
    }),
  )
}
tree = edit()
assert.equal(writes.length, 0, "A drop must open an unsaved draft")
tree
  .find((n) => n.props.testID === "storage-reason")
  .props.onChangeText("Moved pallet to clear bay")
tree = edit()
assert.equal(tree.find((n) => n.props.testID === "storage-save").props.disabled, false)
tree.find((n) => n.props.testID === "storage-save").props.onPress()
tree = edit()
assert.equal(writes.length, 0, "Save opens a review before sending a mutation")
;(async () => {
  await tree.find((n) => n.props.testID === "storage-confirm").props.onPress()
  assert.equal(writes.length, 1)
  assert.equal(writes[0].body.expected_version, 4)
  assert.equal(writes[0].body.confirm, true)
  assert.equal(writes[0].body.bin_id, "b")
  state = []
  const detail = () => {
    cursor = 0
    return nodes(
      StorageEditor({
        plan: { record, action: "edit" },
        warehouse: "QLD",
        bins: { data: bins, isLoading: false, isError: false, error: null, refetch() {} },
        close() {},
      }),
    )
  }
  tree = detail()
  tree
    .find((n) => n.type === "StorageAssignment")
    .props.onChange({ rig_id: null, department: "Maintenance" })
  tree.find((n) => n.type === "ReferencePhoto").props.onChange(["stored/photo.jpg"])
  tree
    .find((n) => n.props.testID === "storage-reason")
    .props.onChangeText("Allocated to maintenance")
  tree.find((n) => n.type === "ReferencePhoto").props.onBusyChange(true)
  tree = detail()
  assert.equal(
    tree.find((n) => n.props.testID === "storage-save").props.disabled,
    true,
    "Wait for photo uploads before saving",
  )
  tree.find((n) => n.type === "ReferencePhoto").props.onBusyChange(false)
  tree = detail()
  tree.find((n) => n.props.testID === "storage-save").props.onPress()
  tree = detail()
  assert.equal(writes.length, 1, "Editing allocation must also wait for confirmation")
  await tree.find((n) => n.props.testID === "storage-confirm").props.onPress()
  assert.equal(writes[1].method, "PUT")
  assert.equal(writes[1].path, "/storage/pallet")
  assert.equal(writes[1].body.department, "Maintenance")
  assert.equal(writes[1].body.photos[0], "stored/photo.jpg")
  assert.equal(writes[1].body.bin_id, undefined, "Photo edits must not move storage")
  console.log(
    "Optional return destinations preserve quantities; pallet moves remain drafts until explicit confirmation and carry a concurrency version.",
  )
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

assert.ok(!allStorage().some(node => node.props.testID === 'storage-bin-settings-busy'))
storageRole='admin'
state=[]
allTree=allStorage()
const settingsButton=allTree.find(node => node.props.testID === 'storage-bin-settings-busy')
assert.ok(settingsButton)
assert.equal(settingsButton.props.disabled,false)
settingsButton.props.onPress()
allTree=allStorage()
assert.equal(allTree.find(node => node.type === 'BinEditor').props.bin.id,'busy')
assert.equal(allTree.find(node => node.props.testID === 'storage-editor').props.visible,false)
allTree.find(node => node.type === 'BinEditor').props.close()
assert.equal(allStorage().find(node => node.props.testID === 'storage-editor').props.visible,true)
