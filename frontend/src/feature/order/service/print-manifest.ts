import { manifestFitScript } from "feature/order/model/manifest-layout"
import type { Order } from "lib/type/order"

export async function printManifest(_order: Order, html: string) {
  const Print = await import("expo-print")
  await Print.printAsync({
    html: html.replace("</body>", `${manifestFitScript}</body>`),
    orientation: Print.Orientation.landscape,
  })
}
