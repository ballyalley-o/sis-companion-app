import { Platform } from "react-native"
import { Order, orderStatus } from "lib/type/order"

export const escapeManifest = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]!))

export function manifestHtml(order: Order) {
  const e = escapeManifest
  const freight = order.dispatch_type === "freight"
  const collection = order.dispatch_type === "collection"
  const title = freight ? "Pickup & delivery manifest" : collection ? "Customer collection manifest" : "Customer delivery manifest"
  const waiting = order.status === "waiting_for_stock" || order.status === "processing" || order.attention_required
  const cancelled = order.status === "cancelled" || order.status === "aborted"
  const field = (label: string, value?: unknown) => `<div class="field"><b>${e(label)}</b><span>${value ? e(value) : "________________________"}</span></div>`
  const heading = (value: string) => `<h2>${value}</h2>`
  const requested = order.items.reduce((total, line) => total + line.qty, 0)
  const allocated = order.items.reduce((total, line) => total + (line.allocated_qty || 0), 0)
  const packages = order.pallet_count + order.stillage_count + (order.box_count || 0) + (order.other_package_count || 0)
  const signature = (label: string, name?: string) => `<div class="sign"><h3>${label}</h3>${field("Name", name)}${field("Signature")}${field("Date")}</div>`
  const goods = order.items.map(line => `<tr>${freight ? "<td></td><td></td>" : ""}<td><strong>${e(line.name)}</strong>${line.needs_po && !cancelled ? `<br><strong class="warning">NEEDS PO: ${e(line.short_qty ?? line.remaining_qty)}</strong>` : ""}</td><td>${e(line.sku)}</td>${freight ? `<td>${e(order.delivery_address)}</td>` : ""}<td class="numeric">${e(line.qty)}</td><td class="numeric">${e(line.allocated_qty || 0)}</td><td></td>${freight ? "<td></td>" : ""}<td></td></tr>`).join("")
  return `<!doctype html><html><head><meta charset="utf-8"><title>${e(title)} ${e(order.manifest_id)}</title><style>
    @page { size: A4 landscape; margin: 12mm } * { box-sizing: border-box } body { margin:0; font:11px Arial,sans-serif; color:#202830; background:#fff }
    header { display:flex; justify-content:space-between; align-items:start; gap:24px; border-bottom:3px solid #7791af; padding-bottom:12px } h1 { text-transform:uppercase; font-size:23px; margin:0; text-align:right; max-width:45% } .brand { font-size:16px; font-weight:bold; margin-bottom:6px }
    h2 { text-transform:uppercase; font-size:13px; border-bottom:1px solid #7791af; padding-bottom:6px; margin:17px 0 9px } h3 { font-size:11px; background:#e5edf7; padding:8px; margin:0 0 8px; text-transform:uppercase }
    .grid { display:grid; grid-template-columns:1fr 1fr; gap:10px 24px } .meta { grid-template-columns:repeat(4,1fr); background:#f2f5f8; border:1px solid #a4afba; padding:10px; margin-top:10px } .field { display:flex; gap:10px; min-width:0; margin-bottom:6px } b { font-size:10px; min-width:100px } span { white-space:pre-wrap; overflow-wrap:anywhere } .status { padding:8px; margin:10px 0; border:1px solid #a4afba; font-weight:bold } .warning { color:#a12019 }
    table { width:100%; border-collapse:collapse; table-layout:fixed } th,td { border:1px solid #9da9b5; padding:8px; text-align:left; overflow-wrap:anywhere; vertical-align:top } th { background:#e5edf7; text-transform:uppercase; font-size:10px } td { min-height:30px } thead { display:table-header-group } tr,.sign { break-inside:avoid } .numeric { text-align:right } .packing { display:flex; flex-wrap:wrap; border:1px solid #9da9b5; padding:10px; gap:18px } .packing b { min-width:0 } .sign { border:1px solid #9da9b5; padding:0 8px 10px } .sign .field { margin-top:14px } .remarks { margin-top:14px; white-space:pre-wrap; overflow-wrap:anywhere } footer { margin-top:20px; color:#586573; font-size:10px; text-align:center }
    </style></head><body>
    <header><div><div class="brand">SITE INVESTIGATION SUPPLY</div><span>${e(order.pickup_address || `${order.warehouse_id} warehouse — address: ________________________`)}</span></div><h1>${e(title)}</h1></header>
    <div class="grid meta">${field("Manifest ID", order.manifest_id || "PENDING")}${field("Order no.", order.order_number)}${field("Printed date", new Date().toLocaleDateString("en-AU"))}${field(collection ? "Collection date" : "Dispatch / delivery date", order.dispatch_date)}</div>
    <div class="status ${waiting || cancelled ? "warning" : ""}">${cancelled ? "CANCELLED — NOT FOR DISPATCH" : waiting ? "NOT READY — WAITING FOR STOCK / PROCESSING" : e(orderStatus(order))}</div>
    ${heading(freight ? "Pickup & delivery details" : "Customer details")}
    <div class="grid">${field("Customer / company", order.customer_name)}${field("Contact number", order.contact_number)}${field(collection ? "Person collecting" : "Representative", order.representative_name)}${field("Vehicle registration", order.vehicle_registration)}${order.rig_number ? field("Rig no.", order.rig_number) : ""}${!collection ? field("Delivery address", order.delivery_address) : ""}${freight ? field("Carrier", order.freight_handler) + field("Connote no.", order.connote_number) + field("Pickup from", `Site Investigation Supply · ${order.warehouse_id}`) : ""}</div>
    ${heading(freight ? "Goods / consignment details" : collection ? "Goods / collection details" : "Goods / delivery details")}
    <table><thead><tr>${freight ? "<th>Consignment ID</th><th>Service</th>" : ""}<th style="width:${freight ? "22" : "40"}%">Item / product description</th><th>SKU</th>${freight ? "<th>Delivery address</th>" : ""}<th>Ordered qty</th><th>Allocated qty</th><th>Weight (kg)</th>${freight ? "<th>Volume (m³)</th>" : ""}<th>DG</th></tr></thead><tbody>${goods}<tr>${freight ? "<td></td><td></td>" : ""}<td><strong>TOTAL</strong></td><td></td>${freight ? "<td></td>" : ""}<td class="numeric">${requested}</td><td class="numeric">${allocated}</td><td></td>${freight ? "<td></td>" : ""}<td></td></tr></tbody></table>
    ${heading("Packing summary")}<div class="packing"><span><b>Pallets:</b> ${e(order.pallet_count)}</span><span><b>Stillages:</b> ${e(order.stillage_count)}</span><span><b>Boxes / cartons:</b> ${e(order.box_count || 0)}</span><span><b>Other:</b> ${e(order.other_package_description || "________________")} (${e(order.other_package_count || 0)})</span><span><b>Total packages:</b> ${e(packages)}</span></div>
    ${heading(collection ? "Collection confirmation" : freight ? "Carrier collection confirmation" : "Delivery confirmation")}
    <p>${collection ? "I acknowledge that the goods listed above have been collected on behalf of the customer." : freight ? "The carrier acknowledges collection of the allocated goods for delivery to the destination shown above." : "I acknowledge receipt of the goods listed above at the delivery address, subject to the remarks below."}</p>
    <div class="grid">${signature(collection || freight ? "Released by — Site Investigation Supply" : "Delivered by — Site Investigation Supply")}${signature(collection ? "Collected by — customer / authorised representative" : freight ? "Collected by — carrier / driver" : "Received by — customer / authorised representative", collection ? order.representative_name : undefined)}</div>
    <div class="remarks"><strong>Remarks / discrepancies:</strong> ${e(order.notes || "________________________________________________________________________________")}</div>
    <footer>${e(title)} · ${e(order.manifest_id)} · Retain a copy for your records. Blank weight, DG and transport fields must be checked and completed before release. Printing does not change stock.</footer></body></html>`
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
