import { orderStatus, type Order } from "lib/type/order"

export const manifestTitle = (order: Order) =>
  order.dispatch_type === "freight"
    ? "Pickup & delivery manifest"
    : order.dispatch_type === "collection"
      ? "Customer collection manifest"
      : "Customer delivery manifest"

export const manifestNotice = (order: Order) =>
  order.status === "draft" || order.status === "preparing"
    ? "DRAFT / PREPARING — NOT FOR DISPATCH"
    : order.status === "cancelled" || order.status === "aborted"
      ? "CANCELLED — NOT FOR DISPATCH"
      : !order.manifest_id ||
          order.status === "waiting_for_stock" ||
          order.status === "processing" ||
          order.attention_required
        ? "NOT READY — WAITING FOR STOCK / PROCESSING"
        : orderStatus(order)
