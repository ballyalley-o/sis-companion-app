import { Order } from "lib/type/order"

export function orderTitle(order: Pick<Order, "order_number">) {
  return order.order_number?.trim()
    ? `Order ${order.order_number.trim()}`
    : "Order number not provided"
}

export function dispatchLabel(order: Pick<Order, "dispatch_type">) {
  return { collection: "Customer collection", delivery: "SIS delivery", freight: "Freight" }[
    order.dispatch_type
  ]
}

export function orderAttention(order: Order) {
  if (order.attention_required) return "Processing interrupted — review order"
  if (order.status !== "waiting_for_stock") return ""
  return order.items.some((line) => line.needs_po)
    ? "NEEDS PO"
    : "Waiting for full-order allocation"
}
