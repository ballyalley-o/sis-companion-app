const assert = require("node:assert/strict")
const React = require("react")
const { source } = require("./support/source.cjs")
let state = [],
  cursor = 0,
  value = "",
  writes = []
const react = {
  useState(initial) {
    const i = cursor++
    if (!(i in state)) state[i] = initial
    return [state[i], (next) => (state[i] = next)]
  },
}
const ui = new Proxy({}, { get: (_, key) => (key === "useToast" ? () => () => {} : key) })
const sites = [
  {
    id: "site-qld",
    kind: "address",
    name: "Legion / SIS QLD",
    address: "57 Unwin St., Pinkenba, QLD 4008, Australia",
    warehouse_id: "QLD",
    active: true,
    version: 0,
  },
  {
    id: "site-nsw",
    kind: "address",
    name: "Legion / SIS NSW",
    address: "11-13 Metters Pl, Wetheril Park 2164, Sydney NSW, Australia",
    warehouse_id: "NSW",
    active: true,
    version: 0,
  },
]
const { PresetField } = source("src/feature/preset/component/preset-field.tsx", {
  react,
  "react-native": { View: "View" },
  "component/ui": ui,
  "component/google-maps-address": { GoogleMapsAddress: "GoogleMapsAddress" },
  "lib/hook": {
    useApi: (url) => ({
      data: url.endsWith("address")
        ? { items: sites, suggestions: [] }
        : {
            items: [{ id: "s", name: "Usual supplier" }],
            suggestions: ["usual SUPPLIER", "Other supplier"],
          },
    }),
  },
})
function nodes(node) {
  return Array.isArray(node)
    ? node.flatMap(nodes)
    : React.isValidElement(node)
      ? [node, ...nodes(node.props.children)]
      : []
}
const render = (kind = "address") => {
  cursor = 0
  return nodes(
    PresetField({
      kind,
      warehouse: "QLD",
      value,
      onChangeText: (next) => (value = next),
      testID: "address",
    }),
  )
}
let tree = render()
assert(!tree.some((n) => n.props.testID === "preset-select-site-qld"))
tree.find((n) => n.type === "Field").props.onFocus({})
tree = render()
assert(tree.some((n) => n.props.testID === "preset-select-site-qld"))
tree.find((n) => n.props.testID === "preset-select-site-qld").props.onPress()
tree = render()
assert.equal(value, sites[0].address)
assert(!tree.some((n) => n.props.testID === "preset-select-site-qld"))
state = []
value = "usual"
tree = render("supplier")
tree.find((n) => n.type === "Field").props.onFocus({})
tree = render("supplier")
assert.equal(
  tree.filter((n) => n.type === "Button" && n.props.title.toLowerCase() === "usual supplier")
    .length,
  1,
)
state = []
const { PresetSetting } = source("src/feature/preset/component/preset-setting.tsx", {
  react,
  "component/ui": ui,
  "@tanstack/react-query": { useQueryClient: () => ({ invalidateQueries: async () => {} }) },
  "lib/api": { api: async (url, options) => writes.push({ url, ...options }) },
  "lib/hook": { useApi: () => ({ data: { items: sites }, isLoading: false, isError: false }) },
})
const setting = () => {
  cursor = 0
  return nodes(PresetSetting())
}
;(async () => {
  tree = setting()
  tree.find((n) => n.props.testIDPrefix === "preset-kind").props.onChange("address")
  tree = setting()
  tree.find((n) => n.props.testID === "preset-edit-site-qld").props.onPress()
  tree = setting()
  tree
    .find((n) => n.props.testID === "preset-address")
    .props.onChangeText("Updated warehouse address")
  tree = setting()
  await tree.find((n) => n.props.testID === "preset-save").props.onPress()
  assert.equal(writes[0].method, "PUT")
  assert.equal(writes[0].body.expected_version, 0)
  assert.equal(writes[0].body.address, "Updated warehouse address")
  console.log(
    "Saved address selection, supplier history deduplication and versioned admin preset editing passed without external address requests.",
  )
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
