export type Arrival = { qty: number; bin_id: string }

/** Untouched PO lines inherit the default bin without copying query data into state. */
export function purchaseArrivals(lines: { line_id: string }[], draft: Record<string, Arrival>, defaultBin: string) {
  return Object.fromEntries(lines.map(line => [line.line_id, {
    qty: draft[line.line_id]?.qty || 0,
    bin_id: draft[line.line_id]?.bin_id || defaultBin,
  }]))
}
