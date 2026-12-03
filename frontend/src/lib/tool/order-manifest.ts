import { Platform } from "react-native"
import { Order, orderStatus } from "lib/type/order"

export const escapeManifest = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]!))

export function manifestHtml(order: Order) {
  const e = escapeManifest
  const requested = order.items.reduce((sum, line) => sum + line.qty, 0)
  const allocated = order.items.reduce((sum, line) => sum + (line.allocated_qty || 0), 0)
  const waiting = order.status === "waiting_for_stock" || order.status === "processing" || order.attention_required
  const cancelled = order.status === "cancelled" || order.status === "aborted"
  const field = (label: string, value: unknown) => `<div><b>${e(label)}</b><span>${e(value || "—")}</span></div>`
  return `<!doctype html><html><head><meta charset="utf-8"><title>SIS manifest ${e(order.manifest_id)}</title><style>
    @page { size: A4; margin: 14mm } * { box-sizing: border-box } body { font: 11px Arial,sans-serif; color: #202830; margin: 0; background: white }
    header { display:flex; justify-content:space-between; gap:20px; border-bottom:3px solid #efb000; padding-bottom:15px; margin-bottom:18px } h1 { font-size:24px; margin:0 0 6px } h2 { font-size:17px; margin:0 0 5px } .number { text-align:right; font-size:26px; font-weight:bold } .status { padding:10px; border:1px solid #7c8792; margin:12px 0; font-weight:bold } .warning { border-color:#b3261e; color:#a12019 }
    .grid { display:grid; grid-template-columns:1fr 1fr; gap:14px; margin:15px 0 } .grid div { break-inside:avoid } b { display:block; font-size:10px; color:#586573; margin-bottom:4px } span { white-space:pre-wrap; overflow-wrap:anywhere } table { border-collapse:collapse; width:100%; margin:20px 0 } th,td { border:1px solid #c5cbd0; padding:8px; text-align:left; vertical-align:top; overflow-wrap:anywhere } th { background:#f0f2f4 } thead { display:table-header-group } tr { break-inside:avoid } .qty { text-align:right; width:13% } .totals { display:flex; flex-wrap:wrap; gap:20px; padding:12px; border:1px solid #c5cbd0 } .notes { white-space:pre-wrap; overflow-wrap:anywhere; margin:18px 0 } .signature { display:grid; grid-template-columns:1fr 1fr; gap:25px; margin-top:35px } .signature div { padding-top:20px; border-bottom:1px solid #8a949c; min-height:45px } footer { margin-top:24px; color:#65717d; font-size:10px }
    </style></head><body><header><div><h1>SIS Companion</h1><h2>Dispatch manifest</h2><span>${e(order.warehouse_id)} warehouse</span></div><div class="number"><b>Manifest ID</b>${e(order.manifest_id || "PENDING")}</div></header>
    <div class="status ${waiting || cancelled ? "warning" : ""}">${cancelled ? "CANCELLED — NOT FOR DISPATCH" : waiting ? "NOT READY — WAITING FOR STOCK / PROCESSING" : e(orderStatus(order))}</div>
    <div class="grid">${field("Order no.", order.order_number)}${field("Created", new Date(order.created_at).toLocaleString("en-AU"))}${field("Customer / company", order.customer_name)}${field("Rig no.", order.rig_number)}${field("Representative", order.representative_name)}${field("Dispatch type", order.dispatch_type === "collection" ? "Customer collection" : "Delivery")}${field("Freight handler", order.freight_handler)}${field("Prepared by", order.created_by)}${order.dispatch_type === "delivery" ? field("Delivery address", order.delivery_address) : ""}</div>
    <table><thead><tr><th>SKU / description</th><th>Allocated bin</th><th class="qty">Ordered</th><th class="qty">Allocated</th><th class="qty">Outstanding</th></tr></thead><tbody>${order.items.map(line => `<tr><td><strong>${e(line.sku)}</strong><br>${e(line.name)}<br>${e(line.unit)}</td><td>${e(order.allocations.filter(a => a.product_id === line.product_id && !a.returned).map(a => `${a.bin_code}: ${a.qty}`).join("; ") || "—")}</td><td class="qty">${e(line.qty)}</td><td class="qty">${e(line.allocated_qty || 0)}</td><td class="qty">${e(line.remaining_qty ?? line.qty)}${line.needs_po && !cancelled ? `<br><strong>NEEDS PO: ${e(line.short_qty ?? line.remaining_qty)}</strong>` : ""}</td></tr>`).join("")}</tbody></table>
    <div class="totals"><div><b>Total items ordered</b>${e(requested)}</div><div><b>Total allocated</b>${e(allocated)}</div><div><b>Product lines</b>${e(order.items.length)}</div><div><b>Pallets</b>${e(order.pallet_count)}</div><div><b>Stillages</b>${e(order.stillage_count)}</div><div><b>Total pallet / stillage</b>${e(order.total_pallet_stillage)}</div></div>
    <div class="notes"><b>Notes</b>${e(order.notes || "—")}</div><div class="signature"><div><b>Collected / received by</b></div><div><b>Signature and date</b></div></div><footer>Manifest ${e(order.manifest_id)} · This document does not deduct stock again. Check allocated quantities before collection or delivery.</footer></body></html>`
}

export async function printOrderManifest(order: Order) {
  const html = manifestHtml(order)
  if (Platform.OS === "web") {
    // Keep window creation synchronous with the user's click.
    const popup = window.open("", "_blank", "width=1000,height=850")
    if (!popup) throw new Error("Allow popups to print the manifest")
    popup.document.open()
    popup.document.write(html)
    popup.document.close()
    popup.focus()
    popup.print()
    return
  }
  const Print = await import("expo-print")
  await Print.printAsync({ html })
}
