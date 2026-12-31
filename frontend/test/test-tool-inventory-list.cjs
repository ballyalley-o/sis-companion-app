const assert = require("node:assert/strict")
const { source } = require("./support/source.cjs")
const { possibleDuplicates, indexTools, selectTools, toolPage, TOOL_PAGE_SIZE } = source(
  "src/feature/tool/model/inventory-list.ts",
)
const tools = Array.from({ length: 184 }, (_, i) => ({
  tool_id: "t" + i,
  name: "Tool " + i,
  code: "TL" + i,
  unit: "ea",
  kind: i % 2 ? "equipment" : "tool",
  category: "Hand tool",
  aliases: i === 183 ? ["Last page target"] : [],
  quantity_recorded: i !== 183,
  warehouse_quantity: i,
  available_quantity: i,
  all_rig_quantity: 0,
  total_quantity: i,
  minimum_quantity: 1,
  locations: [],
}))
const index = indexTools(tools)
const sort = { key: "name", direction: "asc" }
const all = selectTools(index, "", "all", "all", sort)
assert.equal(all.length, 184)
assert.equal(toolPage(all, 1).rows.length, TOOL_PAGE_SIZE)
assert.equal(toolPage(all, 1).from, 1)
assert.equal(toolPage(all, 2).rows[0].tool_id, "t30")
assert.equal(toolPage(all, 1000).rows.length, 4)
assert.equal(toolPage(all, 1000).to, 184)
const last = selectTools(index, "last page target", "all", "all", sort)
assert.equal(toolPage(last, 1).rows[0].tool_id, "t183", "Search must include later pages")
const sorted = selectTools(index, "", "all", "all", { key: "code", direction: "desc" })
assert.equal(toolPage(sorted, 1).rows[0].tool_id, "t183", "Sort is applied before pagination")
assert.equal(selectTools(index, "", "equipment", "all", sort).length, 92)
assert.equal(selectTools(index, "", "all", "unrecorded", sort).length, 1)
assert.equal(selectTools(index, "", "all", "available", sort).length, 183)
assert.equal(selectTools(index, "", "all", "low", sort).length, 2)
const empty = toolPage(selectTools(index, "absent", "all", "all", sort), 1)
assert.equal(empty.rows.length, 0)
assert.equal(empty.from, 0)
assert.equal(empty.to, 0)
assert.equal(empty.pages, 1)
assert.equal(tools[0].tool_id, "t0", "Preparing and sorting must not mutate API data")
console.log(
  "Bounded Tool inventory pages, whole-catalogue search/sort, availability filters and empty/last pages passed.",
)
const sample = [{name:"Rubber hammer",code:"PK-GEN-001",aliases:["Tent mallet"]}]
assert.equal(possibleDuplicates(sample,"Hammer, rubber","",[]).length,1)
assert.equal(possibleDuplicates(sample,"tent-mallet","",[]).length,1)
assert.equal(possibleDuplicates(sample,"Stake","pk-gen-001",[])[0].exact,true)
assert.equal(possibleDuplicates(sample,"Stake","",[]).length,0)

const { mismatchedCode } = source("src/feature/tool/model/code-sequence.ts")
assert.equal(mismatchedCode("PK-GEN-014", "geotech"), true)
assert.equal(mismatchedCode(" pk-geo-014 ", "general"), true)
assert.equal(mismatchedCode("PK-SNC-015", "sonic"), false)
assert.equal(mismatchedCode("CUSTOM-123", "geotech"), false)

const recentTools = indexTools([
  { name: "Earlier", created_at: "2026-12-31T12:00:00+10:00" },
  { name: "Washbore bits", created_at: "2026-12-31T02:00:00.100000Z" },
  { name: "Earlier fraction", created_at: "2026-12-31T02:00:00.099999Z" },
  { name: "Unknown" },
])
assert.deepEqual(Array.from(selectTools(recentTools, "", "all", "all", {
  key: "created_at", direction: "desc",
}), item => item.name), ["Washbore bits", "Earlier fraction", "Earlier", "Unknown"])
