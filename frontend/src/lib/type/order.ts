export type OrderStatus = "processing" | "waiting_for_stock" | "ready" | "on_hold" | "dispatched" | "completed" | "cancelled" | "aborted"
export const ORDER_STATUS: Record<OrderStatus, string> = {
  processing: "Allocating stock", waiting_for_stock: "Waiting for stock", ready: "Ready", on_hold: "On hold", dispatched: "Dispatched", completed: "Completed", cancelled: "Cancelled", aborted: "Creation cancelled",
}
export type OrderLine = { product_id: string; sku: string; name: string; unit: string; qty: number; available_qty: number; short_qty?: number; allocated_qty?: number; remaining_qty?: number; needs_po: boolean }
export type Order = {
  id: string; manifest_id?: string; recipient_type: "rig" | "customer"; warehouse_id: string; order_number: string
  representative_name: string; dispatch_type: "collection" | "delivery"; freight_handler: string; rig_number: string
  customer_name: string; delivery_address: string; status: OrderStatus; pallet_count: number; stillage_count: number
  total_item: number; item_line_count: number; total_pallet_stillage: number; notes: string; items: OrderLine[]
  created_at: string; updated_at: string; created_by: string; attention_required?: boolean
  pending_operation?: { id: string; kind: string } | null; allocations: { product_id: string; bin_code: string; qty: number; returned?: boolean }[]
  history: { at: string; status: OrderStatus; by: string; action: string }[]
}
export type OrderPreview = { items: OrderLine[]; needs_po: boolean; total_item: number; item_line_count: number; total_pallet_stillage: number }
export function orderStatus(order: Pick<Order, "status" | "dispatch_type">) {
  return order.status === "dispatched" && order.dispatch_type === "collection" ? "Collected" : ORDER_STATUS[order.status]
}
