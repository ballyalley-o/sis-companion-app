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
  holders: { rig: string; quantity: number; warehouse: string; last_movement?: string | null }[]
  rig_event?: { label: string; at?: string | null } | null
  available: number
  allocated: number
  total: number
  status: string
}

export const types = { product: "Stock", tool: "Tool", equipment: "Equipment" }

const dateFormat = new Intl.DateTimeFormat("en-AU", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane",
})

function activity(label: string, at?: string | null) {
  return at && Number.isFinite(Date.parse(at))
    ? `${label} ${dateFormat.format(new Date(at))}`
    : `${label} date unknown`
}

export const rigNote = "Rig quantities are recorded balances. Movement dates don’t confirm a physical count."

export function describe(item: Item) {
  const locations = [
    ...item.locations,
    ...(item.rig_event ? [activity(item.rig_event.label, item.rig_event.at)] : []),
    ...item.holders.map((h) => `${h.warehouse} · ${rigOptionLabel(h.rig)} × ${h.quantity} · ${activity("Last movement", h.last_movement)}`),
  ]
  const identity = [item.code, item.serial].filter(Boolean).join(" · ")
  const quantity = (value: number) =>
    item.status === "No recorded balance" || value == null ? "—" : `${value} ${item.unit}`
  const search = [item.name, types[item.kind], identity, item.status, ...item.terms, ...locations]
    .join(" ")
    .toLowerCase()
  return {
    ...item,
    identity,
    availableText: quantity(item.available),
    allocatedText: quantity(item.allocated),
    totalText: quantity(item.total),
    places: locations.length ? locations : ["Location unknown"],
    search,
  }
}

export type Result = ReturnType<typeof describe>

export function reportHtml(rows: Result[], scope: string, date: string, includeRigs: boolean) {
  const e = escapeReport
  return `<!doctype html><html><head><meta charset="utf-8"><title>SIS Inventory</title>
  <style>
  @page{size:A4 landscape;margin:12mm}
  body{font:10pt Arial,sans-serif;color:#192732;margin:0}
  h1{font-size:18pt;margin:0 0 5pt}
  table{border-collapse:collapse;width:100%;table-layout:fixed}
  th,td{border-bottom:1px solid #bcc6ce;text-align:left;padding:6pt;vertical-align:top;overflow-wrap:anywhere}
  th{background:#eef1f4;border-top:2px solid #253849}
  th:nth-child(1){width:21%}th:nth-child(3){width:26%}th:nth-child(7){width:12%}
  tr{break-inside:avoid}small{color:#485966}thead{display:table-header-group}
  @media screen{body{padding:16px}nav{display:flex;gap:20px;align-items:center;margin-bottom:20px}button{padding:10px}}
  @media print{nav{display:none}}
  </style></head><body>
  <h1>SIS · Inventory</h1>
  <p>${e(scope)} · ${e(date)} · ${rows.length} records</p>
  <p>${includeRigs ? "Includes rig holdings. " + rigNote : "Excludes rig holdings. Warehouse reservations are included in Allocated."}</p>
  <table><thead><tr><th>Item / code / serial</th><th>Type</th><th>Location / holder</th><th>Available</th><th>Allocated</th><th>Total</th><th>Status</th></tr></thead>
  <tbody>${rows
    .map(
      (row) => `<tr><td><strong>${e(row.name)}</strong><br><small>${e(row.identity)}</small></td>
  <td>${types[row.kind]}</td><td>${row.places.map(e).join("<br>")}</td><td>${e(row.availableText)}</td>
  <td>${e(row.allocatedText)}</td><td>${e(row.totalText)}</td><td>${e(
        row.status
      )}</td></tr>`
    )
    .join("")}</tbody></table></body></html>`
}
