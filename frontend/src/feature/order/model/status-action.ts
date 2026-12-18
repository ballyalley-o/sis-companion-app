import type { Order } from "lib/type/order"
export function statusActions(order: Order) {
  if (order.pending_operation || order.attention_required || order.status === "processing")
    return [{ label: "Finish interrupted operation", path: "retry", body: undefined }]
  switch (order.status) {
    case "ready":
      return [
        {
          label: order.dispatch_type === "collection" ? "Mark collected" : "Mark dispatched",
          path: "status",
          body: { status: "dispatched" },
        },
        { label: "Put on hold", path: "status", body: { status: "on_hold" } },
      ]
    case "on_hold":
      return [{ label: "Mark ready", path: "status", body: { status: "ready" } }]
    case "dispatched":
      return [{ label: "Mark completed", path: "status", body: { status: "completed" } }]
    default:
      return []
  }
}
