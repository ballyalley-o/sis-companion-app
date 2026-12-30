import { PATH } from "route/path"

export type ConversionKind = "stock" | "tool" | "equipment"
export type ConversionTarget = { id: string; kind: ConversionKind; name: string; code: string; serial_number?: string }

export function targetPath(item: ConversionTarget) {
  if (item.kind === "equipment")
    return PATH.EQUIPMENT_DETAIL.replace("[id]", encodeURIComponent(item.id))
  if (item.kind === "stock") return PATH.PRODUCT_DETAIL.replace("[id]", encodeURIComponent(item.id))
  return `${PATH.TAB_TOOL.replace("/(tab)", "")}?code=${encodeURIComponent(item.code)}`
}
