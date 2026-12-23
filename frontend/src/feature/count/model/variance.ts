import { escapeCount, type CountRecord } from "feature/count/model/report"
export type VarianceScope = "all" | "variance"
export type VarianceOptions = { scope: VarianceScope; search: string }
export type VarianceRow = {
  id: string
  sku: string
  name: string
  bin: string
  expected: number
  counted: number | null
  variance: number | null
  status: string
  found: boolean
  note: string
  countedBy: string
  countedAt: string
}
export const varianceBasis =
  "Variance compares counted quantity with the system snapshot at the start of this count. Posted stock adjustments may differ if stock moved during counting."
export function varianceRows(
  count: CountRecord,
  options: VarianceOptions,
): VarianceRow[] {
  const search = options.search.trim().toLowerCase()
  return count.lines
    .map((line) => {
      const variance =
        line.counted === null ? null : line.counted - line.expected
      return {
        id: line.id,
        sku: line.sku,
        name: line.name,
        bin: line.bin_code || "Unassigned",
        expected: line.expected,
        counted: line.counted,
        variance,
        status:
          variance === null
            ? "Uncounted"
            : variance > 0
              ? "Overage"
              : variance < 0
                ? "Shortage"
                : "Matched",
        found: !!line.found,
        note: line.note || "",
        countedBy: line.counted_by || "",
        countedAt: line.counted_at || "",
      }
    })
    .filter(
      (row) =>
        (options.scope === "all" ||
          (row.variance !== null && row.variance !== 0)) &&
        (!search ||
          `${row.sku} ${row.name} ${row.bin} ${row.note} ${row.countedBy}`
            .toLowerCase()
            .includes(search)),
    )
}
export function varianceSummary(count: CountRecord) {
  const rows = varianceRows(count, { scope: "all", search: "" })
  return {
    total: rows.length,
    counted: rows.filter((r) => r.counted !== null).length,
    shortages: rows.filter((r) => r.status === "Shortage").length,
    overages: rows.filter((r) => r.status === "Overage").length,
    matched: rows.filter((r) => r.status === "Matched").length,
    pending: rows.filter((r) => r.status === "Uncounted").length,
  }
}
export const varianceValue = (value: number | null) =>
  value === null ? "Uncounted" : value > 0 ? `+${value}` : String(value)
export const varianceFilename = (count: CountRecord, extension: string) =>
  `SIS-${count.number}-${count.warehouse_id}-variance.${extension}`.replace(
    /[^a-zA-Z0-9._-]/g,
    "_",
  )
export function csvCell(value: unknown): string {
  let text = String(value ?? "")
  // Spreadsheet programs must treat entered labels/notes as text, not formulas.
  if (typeof value === "string" && /^[\s\u0000-\u001f]*[=+@-]/.test(text))
    text = "'" + text
  return `"${text.replace(/"/g, '\"\"')}"`
}
export function varianceCsv(
  count: CountRecord,
  rows: VarianceRow[],
  options: VarianceOptions,
) {
  const headers = [
    "Count number",
    "Count name",
    "Warehouse",
    "Count status",
    "Created at",
    "Completed at",
    "View",
    "Search",
    "SKU",
    "Product",
    "Bin",
    "Expected at count start",
    "Counted",
    "Variance",
    "Result",
    "Found item",
    "Notes",
    "Counted by",
    "Counted at",
  ]
  const data = rows.map((row) => [
    count.number,
    count.name,
    count.warehouse_id,
    count.status,
    count.created_at,
    count.completed_at || "",
    options.scope === "all" ? "All rows" : "Variances only",
    options.search,
    row.sku,
    row.name,
    row.bin,
    row.expected,
    row.counted ?? "",
    row.variance ?? "",
    row.status,
    row.found ? "Yes" : "No",
    row.note,
    row.countedBy,
    row.countedAt,
  ])
  // Preserve report identity even for a zero-result view.
  if (!data.length)
    data.push([
      count.number,
      count.name,
      count.warehouse_id,
      count.status,
      count.created_at,
      count.completed_at || "",
      options.scope === "all" ? "All rows" : "Variances only",
      options.search,
      "",
      "",
      "",
      "",
      "",
      "",
      "No rows in selected view",
      "",
      "",
      "",
      "",
    ])
  return (
    "\uFEFF" +
    [headers, ...data].map((row) => row.map(csvCell).join(",")).join("\r\n") +
    "\r\n"
  )
}
export function varianceHtml(
  count: CountRecord,
  rows: VarianceRow[],
  options: VarianceOptions,
) {
  const e = escapeCount,
    summary = varianceSummary(count)
  const heading =
    count.status === "completed"
      ? "Completed count"
      : "IN PROGRESS - not a final posted report"
  return `<!doctype html><html><head><meta charset="utf-8"><title>${e(count.number)} - Variance summary</title><style>@page{size:A4 landscape;margin:12mm}body{font:11px Arial,sans-serif;color:#202830;background:#fff}h1{font-size:22px}p{line-height:1.4}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:7px;border:1px solid #bec5cd;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#e8edf2}thead{display:table-header-group}tr{break-inside:avoid}.meta{font-size:10px;color:#52606e}.tools{display:flex;gap:8px;flex-wrap:wrap;padding:12px;background:#e8edf2}.tools button,.tools a{padding:9px;font:inherit}@media print{.tools{display:none}}</style></head><body><h1>Stocktake variance summary</h1><p><strong>${e(count.number)} - ${e(count.name)}</strong><br>${e(count.warehouse_id)} | ${e(count.type)} | ${e(heading)}<br>Created: ${e(count.created_at)} | Completed: ${e(count.completed_at || "Not completed")} | Created by: ${e(count.created_by)}</p><p>${summary.total} rows | ${summary.counted} counted | ${summary.shortages} shortage rows | ${summary.overages} overage rows | ${summary.matched} matched | ${summary.pending} uncounted</p><p class="meta">${e(varianceBasis)}<br>View: ${options.scope === "all" ? "All rows" : "Variances only"} | Search: ${e(options.search || "None")} | ${rows.length} rows shown. Uncounted quantities are not treated as zero.</p><table><colgroup><col style="width:24%"><col style="width:12%"><col style="width:8%"><col style="width:8%"><col style="width:8%"><col style="width:10%"><col style="width:30%"></colgroup><thead><tr><th>Product / SKU</th><th>Bin</th><th>Expected</th><th>Counted</th><th>Variance</th><th>Result</th><th>Notes / counted by</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${e(row.name)}<br>${e(row.sku)}</td><td>${e(row.bin)}</td><td>${e(row.expected)}</td><td>${row.counted === null ? "Uncounted" : e(row.counted)}</td><td>${e(varianceValue(row.variance))}</td><td>${e(row.status)}${row.found ? " / Found item" : ""}</td><td>${e(row.note)}${row.countedBy ? `<br>${e(row.countedBy)} | ${e(row.countedAt)}` : ""}</td></tr>`).join("") || '<tr><td colspan="7">No rows in the selected view.</td></tr>'}</tbody></table><p class="meta">Read-only report. Downloading or printing does not complete counts or adjust stock. Quantities with different units are not combined into a net total.</p></body></html>`
}
