import { escapeReport } from "feature/rig-report/model/report"
import { rigOptionLabel } from "feature/rig/model/label"

export type Item = {
  id: string
  kind: "product" | "tool" | "equipment"
  name: string
  code: string
  serial?: string
  terms: string[]
  unit: string
  locations: string[]
  holders: { rig: string; quantity: number; warehouse: string }[]
  available: number
  status: string
}

export const types = { product: "Stock", tool: "Tool", equipment: "Equipment" }

export function describe(item: Item) {
  const locations = [
    ...item.locations,
    ...item.holders.map((h) => `${h.warehouse} · ${rigOptionLabel(h.rig)} × ${h.quantity}`),
  ]
  const identity = [types[item.kind], item.code, item.serial].filter(Boolean).join(" · ")
  const available = item.status === "No recorded balance" ? "—" : `${item.available} ${item.unit}`
  const search = [item.name, identity, item.status, ...item.terms, ...locations]
    .join(" ")
    .toLowerCase()
  return {
    ...item,
    identity,
    availableText: available,
    places: locations.length ? locations : ["Location unknown"],
    search,
  }
}

export type Result = ReturnType<typeof describe>

export function reportHtml(rows: Result[], scope: string, date: string) {
  const e = escapeReport
  return `<!doctype html><html><head><meta charset="utf-8"><title>SIS Inventory enquiry</title>
  <style>
  @page{size:A4 landscape;margin:12mm}
  body{font:10pt Arial,sans-serif;color:#192732;margin:0}
  h1{font-size:18pt;margin:0 0 5pt}
  table{border-collapse:collapse;width:100%;table-layout:fixed}
  th,td{border-bottom:1px solid #bcc6ce;text-align:left;padding:6pt;vertical-align:top;overflow-wrap:anywhere}
  th{background:#eef1f4;border-top:2px solid #253849}
  th:nth-child(1){width:30%}th:nth-child(2){width:38%}th:nth-child(3){width:12%}
  tr{break-inside:avoid}small{color:#485966}thead{display:table-header-group}
  @media screen{body{padding:16px}nav{display:flex;gap:20px;align-items:center;margin-bottom:20px}button{padding:10px}}
  @media print{nav{display:none}}
  </style></head><body>
  <h1>SIS · Inventory enquiry</h1>
  <p>${e(scope)} · ${e(date)} · ${rows.length} records</p>
  <p>Location quantities show recorded holdings. Available excludes rig holdings and reservations.</p>
  <table><thead><tr><th>Item / code / serial</th><th>Location / holder</th><th>Available</th><th>Status</th></tr></thead>
  <tbody>${rows
    .map(
      (row) => `<tr><td><strong>${e(row.name)}</strong><br><small>${e(row.identity)}</small></td>
  <td>${row.places.map(e).join("<br>")}</td><td>${e(row.availableText)}</td><td>${e(
        row.status
      )}</td></tr>`
    )
    .join("")}</tbody></table></body></html>`
}
