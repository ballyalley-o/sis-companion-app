export type PackageKind = "pallet" | "carton" | "stillage" | "other"
export type PackageDimension = {
  kind: PackageKind
  package_number: number
  length_mm: number
  width_mm: number
  height_mm: number
}

export type OrderStatus =
  | "draft"
  | "preparing"
  | "processing"
  | "waiting_for_stock"
  | "ready"
  | "on_hold"
  | "dispatched"
  | "completed"
  | "cancelled"
  | "aborted"
export const ORDER_STATUS: Record<OrderStatus, string> = {
  draft: "Draft",
  preparing: "Preparing",
  processing: "Allocating stock",
  waiting_for_stock: "Waiting for stock",
  ready: "Ready",
  on_hold: "On hold",
  dispatched: "Dispatched",
  completed: "Completed",
  cancelled: "Cancelled",
  aborted: "Creation cancelled",
}
export type OrderLine = {
  product_id: string
  sku: string
  name: string
  unit: string
  qty: number
  available_qty: number
  short_qty?: number
  allocated_qty?: number
  remaining_qty?: number
  needs_po: boolean
}
export type SupplierLine = { name: string; supplier: string; qty?: number | null; note: string }
export type ManualLine = {
  name: string
  sku: string
  qty: number
  unit: string
  note: string
  include_manifest: boolean
}
export type Order = {
  manual_items?: ManualLine[]
  supplier_items?: SupplierLine[]
  package_dimensions?: PackageDimension[]
  requested_status?: "draft" | "preparing" | "ready" | "on_hold"
  id: string
  manifest_id?: string
  recipient_type: "rig" | "customer" | "warehouse"
  destination_site?: string
  warehouse_id: string
  order_number: string
  representative_name: string
  dispatch_type: "collection" | "delivery" | "freight"
  freight_handler: string
  rig_number: string
  dispatch_date?: string
  contact_number?: string
  vehicle_registration?: string
  connote_number?: string
  pickup_address?: string
  box_count?: number
  other_package_count?: number
  other_package_description?: string
  customer_name: string
  delivery_address: string
  status: OrderStatus
  pallet_count: number
  stillage_count: number
  total_item: number
  item_line_count: number
  total_pallet_stillage: number
  notes: string
  items: OrderLine[]
  created_at: string
  updated_at: string
  created_by: string
  attention_required?: boolean
  pending_operation?: { id: string; kind: string } | null
  allocations: { product_id: string; bin_code: string; qty: number; returned?: boolean }[]
  history: { at: string; status: OrderStatus; by: string; action: string }[]
}
export type OrderPreview = {
  items: OrderLine[]
  needs_po: boolean
  total_item: number
  item_line_count: number
  total_pallet_stillage: number
}
export function orderStatus(order: Pick<Order, "status" | "dispatch_type">) {
  return order.status === "dispatched" && order.dispatch_type === "collection"
    ? "Collected"
    : ORDER_STATUS[order.status]
}
