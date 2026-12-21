export type ToolChoice = {
  tool_id: string
  name: string
  code: string
  unit: string
  category?: string
  aliases?: string[]
  available_quantity: number
  rig_quantity: number
  locations: { bin_id: string; bin_code: string; active: boolean; available_quantity: number }[]
}
export type ToolDraft = {
  tool_id: string
  quantity: string
  source: "existing" | "warehouse"
  bin_id: string
  note: string
}
export type ToolLine = {
  tool_id: string
  quantity: number
  source: "existing" | "warehouse"
  bin_id: string
  note: string
  action: "allocate"
}
export function draftTool(tool: ToolChoice, source: ToolDraft["source"]): ToolDraft {
  const bins = tool.locations.filter((row) => row.active && row.available_quantity > 0)
  return {
    tool_id: tool.tool_id,
    quantity: "",
    source,
    bin_id: source === "warehouse" && bins.length === 1 ? bins[0].bin_id : "",
    note: "",
  }
}
export function toolList(rows: ToolDraft[], tools: ToolChoice[], note: string) {
  const errors: Record<string, string> = {}
  const items: ToolLine[] = []
  const totals: Record<string, number> = {}
  for (const row of rows) {
    const tool = tools.find((tool) => tool.tool_id === row.tool_id)
    const quantity = Number(row.quantity)
    const reason = (row.note || note).trim()
    const bin = tool?.locations.find((bin) => bin.bin_id === row.bin_id && bin.active)
    const problem = !tool
      ? "Catalogue item unavailable"
      : row.quantity.trim() === "" || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1e9
        ? "Enter a positive quantity"
        : reason.length < 3 || reason.length > 500
          ? "Add a reason (3–500 characters)"
          : row.source === "warehouse" && (!bin || quantity > bin.available_quantity)
            ? "Choose a bin with enough available tools"
            : ""
    if (problem) errors[row.tool_id] = problem
    items.push({
      tool_id: row.tool_id,
      quantity,
      source: row.source,
      bin_id: row.source === "existing" ? "" : row.bin_id,
      note: reason,
      action: "allocate",
    })
    if (tool && Number.isFinite(quantity) && quantity > 0)
      totals[tool.unit] = (totals[tool.unit] || 0) + quantity
  }
  return {
    items,
    errors,
    totals,
    valid:
      rows.length > 0 &&
      rows.length <= 200 &&
      new Set(rows.map((row) => row.tool_id)).size === rows.length &&
      !Object.keys(errors).length,
  }
}
