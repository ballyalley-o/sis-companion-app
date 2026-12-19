const assert = require("node:assert/strict")
const React = require("react")
const { source } = require("./support/source.cjs")
let state = [],
  cursor = 0,
  writes = []
const react = {
  useState(initial) {
    const i = cursor++
    if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial
    return [state[i], (value) => (state[i] = typeof value === "function" ? value(state[i]) : value)]
  },
}
const pickup = {
  id: "reserved",
  name: "PVC",
  sku: "PVC",
  quantity: 4,
  unit: "ea",
  bin_code: "SEC4-L2-B06",
  status: "reserved",
}
const { RigContents } = source("src/feature/rig/component/rig-contents.tsx", {
  react,
  "react-native": { View: "View", ScrollView:"ScrollView", Pressable:"Pressable",useWindowDimensions:()=>({width:390}) },
  "design/theme":{useTheme:()=>({colors:{}})},
  "@tanstack/react-query": { useQueryClient: () => ({ invalidateQueries: async () => {} }) },
  "lib/api": { api: async (url, options) => {writes.push({ url, ...options });return url.endsWith("/batch")?{all_saved:true,items:options.body.items.map((_,index)=>({index,status:"saved"}))}:{ok:true}} },
  "lib/hook": {
    useApi: (url) => ({
      data: !url
        ? undefined
        : url.startsWith("/products")
          ? [
              {
                id: "p",
                name: "PVC",
                sku: "PVC",
                unit: "ea",
                locations: [
                  {
                    bin_id: "b",
                    bin_code: "SEC4-L2-B06",
                    warehouse_id: "QLD",
                    qty: 10,
                    available_qty: 6,
                  },
                ],
              },
            ]
          : {
              products: [],
              tools: [{ id: "t", name: "Spanners", quantity: 0, unit: "set", version: 2 }],
              pickup: [pickup],
            },
    }),
  },
  "state/auth": { useAuth: () => ({ user: { role: "admin" } }), isStaff: () => true },
  "component/ui": new Proxy(
    {},
    { get: (_, name) => (name === "useToast" ? () => () => {} : name) },
  ),
  "feature/rig/component/rig-consumable": { RigConsumable: "RigConsumable" },
  "feature/rig/component/allocated-equipment": { AllocatedEquipment: "AllocatedEquipment" },
})
function nodes(node) {
  return Array.isArray(node)
    ? node.flatMap(nodes)
    : React.isValidElement(node)
      ? [node, ...nodes(typeof node.type === "function" ? node.type(node.props) : node.props.children)]
      : []
}
const render = () => {
  cursor = 0
  return nodes(RigContents({ id: "r21", warehouse: "QLD", equipment: [], loans: [] }))
}
const get = (tree, id) => tree.find((node) => node.props.testID === id)
;(async () => {
  let tree = render()
  get(tree, "rig-allocate-stock").props.onPress()
  tree = render()
  get(tree, "rig-product-search").props.onChangeText("PVC")
  tree = render()
  get(tree, "rig-product-p-b").props.onPress()
  get(tree, "rig-content-quantity").props.onChangeText("4")
  tree = render()
  get(tree, "rig-content-save").props.onPress()
  tree = render()
  assert.equal(writes.length, 0)
  get(tree,"rig-list-review").props.onPress()
  tree=render()
  await get(tree, "rig-allocation-confirm").props.onPress()
  assert.equal(writes[0].url, "/rig-accounts/r21/consumables/batch")
  assert.equal(writes[0].body.items[0].quantity, 4)
  assert.equal(writes[0].body.items[0].bin_id, "b")
  assert.equal(writes[0].body.confirm, true)
  tree = render()
  get(tree, "rig-pickup-reserved").props.onPress()
  tree = render()
  get(tree, "rig-pickup-collector").props.onChangeText("Crew member")
  get(tree, "rig-pickup-note").props.onChangeText("Collected from warehouse")
  tree = render()
  await get(tree, "rig-pickup-confirm").props.onPress()
  assert.equal(writes[1].url, "/rig-accounts/r21/pickup/reserved/collect")
  assert.equal(writes[1].body.collector, "Crew member")
  tree = render()
  get(tree, "rig-tool-edit-t").props.onPress()
  tree = render()
  assert.equal(
    get(tree, "rig-content-quantity").props.value,
    "0",
    "Opening zero quantity must retain it",
  )
  get(tree,"rig-add-tool").props.onPress()
  tree=render()
  get(tree,"rig-tool-name").props.onChangeText("Augers")
  get(tree,"rig-content-quantity").props.onChangeText("16.5")
  get(tree,"rig-tool-unit").props.onChangeText("m")
  get(tree,"rig-tool-details").props.onChangeText("150mm")
  tree=render();get(tree,"rig-content-save").props.onPress()
  tree=render();get(tree,"rig-tool-name").props.onChangeText("Spanners")
  get(tree,"rig-content-quantity").props.onChangeText("2")
  tree=render();get(tree,"rig-content-save").props.onPress()
  tree=render()
  assert.equal(writes.length,2,"Adding tool entries must not write before list confirmation")
  assert(get(tree,"rig-entry-1"))
  get(tree,"rig-entry-edit-0").props.onPress()
  tree=render();get(tree,"rig-content-quantity").props.onChangeText("15")
  tree=render();get(tree,"rig-content-save").props.onPress()
  tree=render();get(tree,"rig-list-review").props.onPress()
  tree=render();await get(tree,"rig-tool-list-confirm").props.onPress()
  assert.equal(writes[2].url,"/rig-accounts/r21/contents/batch")
  assert.equal(writes[2].body.items.length,2)
  assert.equal(writes[2].body.items[0].quantity,15)
  assert.equal(writes[2].body.items[0].details,"150mm")
  assert.equal(writes[2].body.items[1].details,"")
  assert.equal(writes[2].body.items[1].quantity,2)
  assert.equal(writes[2].body.items[1].unit,"ea")
  assert(!Object.hasOwn(writes[2].body.items[0],"kind"))
  const { rigClassificationOptions } = source("src/feature/rig/model/classification.ts")
  assert.equal(
    rigClassificationOptions.map((option) => option.value).join(","),
    ",sonic,geotechnical,geoprobe",
  )
  const { BinNamingGuide } = source("src/feature/warehouse/component/bin-naming-guide.tsx", {
    "component/ui": { Body: "Body", Card: "Card", Label: "Label", Mono: "Mono" },
  })
  const text = (node) =>
    Array.isArray(node)
      ? node.map(text).join("")
      : React.isValidElement(node)
        ? text(node.props.children)
        : String(node || "")
  const guide = text(BinNamingGuide({ code: "sec4-l2-b6" }))
  assert(guide.includes("SEC4-L2-B06"))
  assert(guide.includes("STOREROOM-SHELF"))
  assert(guide.includes("YARD-P01"))
  console.log(
    "Rig reservation review, explicit collection, zero tool quantities, classification choices and padded bin naming guidance passed.",
  )
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
