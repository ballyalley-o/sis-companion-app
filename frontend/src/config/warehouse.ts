/** Inventory ledgers; asset ownership groups and state allocations are separate. */
export const warehouseIds = ["QLD", "NSW", "TOWNSVILLE"]
export const warehouseLabel = (value: string) => (value?.toUpperCase() === "TOWNSVILLE" ? "TSV" : value)
export const warehouseOptions = warehouseIds.map((value) => ({
  value,
  label: warehouseLabel(value),
}))
