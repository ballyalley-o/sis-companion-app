import type { Href } from "expo-router"
import { PATH } from "route/path"
export function notificationDestination(ref?: { type: string; id: string }): Href | null {
  if (typeof ref?.id !== "string" || typeof ref.type !== "string" || !ref.id.trim()) return null
  const type = ref.type.toLowerCase().replace(/[- ]/g, "_")
  const destinations = {
    request: PATH.REQUEST_DETAIL,
    stock_request: PATH.REQUEST_DETAIL,
    take_request: PATH.REQUEST_DETAIL,
    return_request: PATH.REQUEST_DETAIL,
    equipment: PATH.EQUIPMENT_DETAIL,
    count: PATH.COUNT_DETAIL,
    stocktake: PATH.COUNT_DETAIL,
    product: PATH.PRODUCT_DETAIL,
    trip: PATH.TRIP_DETAIL,
    order: PATH.ORDER_DETAIL,
    bin: PATH.BIN_DETAIL,
    rig: PATH.RIG_DETAIL,
    receipt: PATH.RECEIPT_DETAIL,
    equipment_handover: PATH.EQUIPMENT_HANDOVER,
    kit: PATH.KIT_DETAIL,
  }
  if (Object.prototype.hasOwnProperty.call(destinations, type)) {
    const detail = destinations[type as keyof typeof destinations]
    return { pathname: detail, params: { id: ref.id } } as Href
  }
  if (type === "reorder") return { pathname: PATH.REORDER, params: { id: ref.id } }
  if (["join_request", "user"].includes(type)) return PATH.USER
  return null
}
