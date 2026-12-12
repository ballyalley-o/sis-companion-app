import { equipmentNicknames } from "feature/equipment/model/nickname"
import { kitAmount, type KitContent } from "feature/equipment/model/setup"
export type ChecklistEquipment = {
  code: string
  name: string
  nicknames?: string[]
  nickname?: string
  serial_number?: string
  warehouse_id?: string
  storage_location?: string
  kit_items?: KitContent[]
  kit_contents?: string[]
}
export function checklistRows(e: ChecklistEquipment) {
  return (e.kit_items || (e.kit_contents || []).map((name) => ({ name, quantity: 1 }))).map(
    (item: KitContent) => ({
      name: item.name,
      expected: kitAmount(item, item.quantity),
      missing: item.missing_quantity
        ? `Known missing: ${kitAmount(item, item.missing_quantity)}. ${item.missing_note || ""}`
        : "",
    }),
  )
}
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  )
export function checklistHtml(e: ChecklistEquipment) {
  const rows = checklistRows(e)
  const field = (label: string, value = "") =>
    `<div class="field"><strong>${escape(label)}</strong><div>${escape(value) || "&nbsp;"}</div></div>`
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Equipment Loan Form</title><style>
  @page{size:A4;margin:15mm}*{box-sizing:border-box}body{font:11px Arial,sans-serif;color:#202830;margin:0;background:white}
  header{position:relative;padding-top:3mm;padding-right:40mm}header>strong{font-size:11px}h1{font-size:28pt;margin:7mm 0 3mm}.record{position:absolute;top:0;right:0;width:32mm;text-align:center;font-weight:bold}.record span{display:block;height:10mm;border-bottom:1px solid #85949f}
  .equipment{margin:0 0 6mm;color:#53616d}.identity{display:grid;grid-template-columns:1fr 1fr;gap:5mm 8mm;margin:8mm 0}.field strong{display:block;font-size:10px}.field div{min-height:8mm;border-bottom:1px solid #85949f;padding-top:3mm;overflow-wrap:anywhere}
  h2{font-size:12px;margin:5mm 0 2mm}table{width:100%;border-collapse:collapse}th,td{border:1px solid #9ca8b2;padding:6px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#edf0f2}thead{display:table-header-group}tr{break-inside:avoid}small{display:block;margin-top:4px}
  footer{break-inside:avoid;margin-top:6mm}.line{height:8mm;border-bottom:1px solid #85949f}.acknowledgement{margin:9mm 0}.notice{font-size:9px;color:#53616d;margin-top:5mm}.print-toolbar{position:sticky;top:0;z-index:10;padding:12px;margin-bottom:16px;background:#edf0f2}.print-toolbar button,.print-toolbar a{min-height:44px;display:inline-block;padding:12px;margin:4px;font:14px Arial}@media print{.print-toolbar{display:none!important}}
  </style></head><body><header><strong>SIS / WAREHOUSE OPERATIONS</strong><div class="record">Record no.<span></span></div><h1>Equipment Loan Form</h1></header><p class="equipment">${escape(e.name)}${equipmentNicknames(e).length ? ` — ${escape(equipmentNicknames(e).join(", "))}` : ""}</p>
  <div class="identity">${field("Kit ID", e.code)}${field("Warehouse", e.warehouse_id)}${field("Rig no.")}${field("Serial no.", e.serial_number || "Not recorded")}${field("Planned collection date")}${field("Expected return date")}${field("Handed over by")}${field("Received by / current holder")}</div>
  <h2>Kit contents and accessory check</h2><table><thead><tr><th style="width:34%">Kit content</th><th>Expected</th><th>Sign out<br>Check / amount</th><th>Return<br>Check / amount</th><th style="width:20%">Notes</th></tr></thead><tbody>${rows.length ? rows.map((row) => `<tr><td>${escape(row.name)}${row.missing ? `<small>${escape(row.missing)}</small>` : ""}</td><td>${escape(row.expected)}</td><td>[ ] __________</td><td>[ ] __________</td><td>&nbsp;</td></tr>`).join("") : '<tr><td colspan="5">No separate kit contents recorded. Confirm the complete unit and any accessories supplied.</td></tr>'}</tbody></table>
  <footer><h2>Condition and accessory check</h2><div class="line"></div><h2>Missing items, damage or notes</h2><div class="line"></div><p class="acknowledgement">I confirm I received the kit and accessories recorded above.</p><div class="identity">${field("Receiver signature")}${field("Date signed")}</div><p class="notice">Record the completed handover in SIS Companion. Printing this form does not sign out or return equipment.</p></footer></body></html>`
}
