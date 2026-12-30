export type RequestLine = {
  product_id: string
  sku: string
  name: string
  unit: string
  bin_id: string
  bin_code: string
  qty: number
  avail: number
  used_qty?: number
  used_review?: boolean
}
export type RequestDraft = {
  lines: RequestLine[]
  rig: string
  assignment: "rig" | "department"
  department: string
  date: string
}
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}
export function newRequestDraft(): RequestDraft {
  return { lines: [], rig: "", assignment: "rig", department: "", date: localDate() }
}
