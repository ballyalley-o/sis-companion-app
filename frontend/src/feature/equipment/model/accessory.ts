import type { IconName } from "component/ui"
import type { RecordRow } from "feature/equipment/model/record"

type Highlight = NonNullable<RecordRow["kit_highlights"]>[number]
const icons: [RegExp, IconName][] = [
  [/wheel.*bag|bag.*wheel/i, "bag-carry-on"],
  [/\bbags?\b|carry case/i, "bag-personal-outline"],
  [/hammer|mallet/i, "hammer"],
  [/stakes?\b|\bpegs?\b/i, "nail"],
  [/gazebo|tent\b/i, "tent"],
  [/batter(y|ies)/i, "battery-outline"],
  [/charger|power supply|adapter|adaptor/i, "power-plug-outline"],
  [/cable|lead\b/i, "cable-data"],
  [/pump|hose/i, "water-pump"],
  [/wrench|spanner/i, "wrench-outline"]
]

export function accessory(item: Highlight, contents: RecordRow["kit_items"]) {
  const link = contents?.find((entry) => entry.name === item.name)
  const parts = item.name.split(" · ")
  const linked = link?.tool_id || link?.equipment_id
  const code = link?.stock_sku || (linked && parts.length > 1 ? parts.shift() : "")
  const name = parts.join(" · ")
  const icon =
    icons.find(([pattern]) => pattern.test(name))?.[1] ??
    (link?.tool_id ? "toolbox-outline" : "package-variant")
  const status = { present: "Present", unchecked: "Unchecked", missing: "Missing" }[item.state]
  const amount = item.unit ? `${item.quantity} ${item.unit}` : `× ${item.quantity}`
  const detail = [code, status, amount].filter(Boolean).join(" · ")
  return { icon, name, detail }
}
