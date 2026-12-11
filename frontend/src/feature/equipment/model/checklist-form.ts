import { kitAmount, type KitContent } from "feature/equipment/model/setup"
export type ChecklistEquipment = {
  code: string
  name: string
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
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Equipment contents checklist</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:11px Arial,sans-serif;color:#202830;margin:0;background:white}h1{font-size:22px;margin:8px 0}h2{font-size:13px;margin:16px 0 6px}.identity{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:14px 0}table{width:100%;border-collapse:collapse}th,td{border:1px solid #9ca8b2;padding:7px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#edf0f2}thead{display:table-header-group}tr{break-inside:avoid}small{display:block;margin-top:4px}footer{break-inside:avoid}.line{min-height:26px;border-bottom:1px solid #9ca8b2;margin:8px 0}.notice{color:#53616d}.print-toolbar{padding:12px;margin-bottom:16px;background:#edf0f2}.print-toolbar button,.print-toolbar a{display:inline-block;padding:12px;margin:4px;font:14px Arial}@media print{.print-toolbar{display:none!important}}</style></head><body><strong>SIS / WAREHOUSE OPERATIONS</strong><h1>Equipment contents checklist</h1><p>${escape(e.name)}${e.nickname ? ` — ${escape(e.nickname)}` : ""}</p><div class="identity"><div>Kit ID: <strong>${escape(e.code)}</strong></div><div>Serial no.: <strong>${escape(e.serial_number || "Not recorded")}</strong></div><div>Home base: ${escape(e.warehouse_id || "Not recorded")}</div><div>Storage: ${escape(e.storage_location || "Not assigned")}</div></div><p>Record no.: ____________________ &nbsp; Rig / department: ____________________</p><table><thead><tr><th style="width:34%">Kit content</th><th>Expected</th><th>Sign out<br>Check / amount</th><th>Return<br>Check / amount</th><th style="width:20%">Notes</th></tr></thead><tbody>${rows.length ? rows.map((row) => `<tr><td>${escape(row.name)}${row.missing ? `<small>${escape(row.missing)}</small>` : ""}</td><td>${escape(row.expected)}</td><td>[ ] __________</td><td>[ ] __________</td><td>&nbsp;</td></tr>`).join("") : '<tr><td colspan="5">No separate kit contents recorded. Confirm the complete unit and any accessories supplied.</td></tr>'}</tbody></table><footer><h2>Condition / missing contents</h2><div class="line"></div><div class="line"></div><h2>Sign out</h2><p>Released by: ____________________ &nbsp; Collected by: ____________________</p><p>Collector signature: ____________________ &nbsp; Date: ____________________</p><h2>Return</h2><p>Returned by: ____________________ &nbsp; Received by: ____________________</p><p>Receiver signature: ____________________ &nbsp; Date: ____________________</p><p class="notice">Record the completed handover in SIS Companion. Printing this form does not sign out or return equipment.</p></footer></body></html>`
}
