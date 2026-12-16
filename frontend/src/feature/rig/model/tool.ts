export type ToolDetail = { label: string; value: string }
export type RigTool = {
  id: string
  name: string
  quantity: number
  unit: string
  version: number
  category?: string
  details?: string
  identifier?: string
  detail_fields?: ToolDetail[]
}
// Suggestions from the supplied packing lists; choosing one never declares a quantity or posts stock.
export const toolExamples: Record<string, string[]> = {
  General: [
    "Wheel barrow",
    "Hand auger",
    "Spill kit",
    "Shovel",
    "Crow bar",
    "Spanner set",
    "Garden hose",
    "Socket set",
  ],
  "Power tools": [
    "Cordless drill",
    "Cordless grinder",
    "Generator",
    "Jack hammer",
    "Pressure washer",
  ],
  "Concrete coring": ["Drill motor", "Drill stand", "Water pump", "Core bit", "RCD", "Power leads"],
  Auger: ["150mm augers", "Auger drive", "Auger bits", "Auger pins", "Auger plate"],
  SPT: ["SPT spoons", "Sand catchers", "SPT rods", "SPT anvil", "Drive sub"],
  "U-push tube": ["U-push tube drive", "U-tube crossover sub", "U-push tubes"],
  PWT: ["PWT casing", "PWT drive sub", "PWT haul plug", "PWT casing shoes"],
  HWT: ["HWT casing", "HWT drive sub", "HWT haul plug", "HWT casing advancer"],
  PQ: [
    "PQ core barrel",
    "PQ inner tube complete",
    "PQ drill bits",
    "PQ lifters",
    "PQ rod spanners",
  ],
}
