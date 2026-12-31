import { ProductRecord } from "feature/product/model/type"

export type StockProduct = ProductRecord & { created_at?:string; updated_at?:string; totals: Record<string, number> }
export type StockFilter = {
  availability: string
  location: string
  sort: string
  direction: "asc" | "desc"
}
export const initialStockFilter: StockFilter = {
  availability: "all",
  location: "",
  sort: "name",
  direction: "asc",
}

export function stockQuantity(product: StockProduct, warehouse: string) {
  return warehouse
    ? product.totals[warehouse] || 0
    : Object.values(product.totals).reduce((sum, qty) => sum + qty, 0)
}

export function selectStock(products: StockProduct[], warehouse: string, filter: StockFilter) {
  const location = filter.location.trim().toLowerCase()
  const quantity = (product: StockProduct) => stockQuantity(product, warehouse)
  return products
    .filter((product) => {
      const qty = quantity(product)
      const availability =
        filter.availability === "all" ||
        (filter.availability === "available" && qty > 0) ||
        (filter.availability === "low" && qty > 0 && qty <= product.reorder_level) ||
        (filter.availability === "empty" && qty === 0)
      return (
        availability &&
        (!location ||
          product.locations.some(
            (bin) =>
              (!warehouse || !bin.warehouse_id || bin.warehouse_id === warehouse) &&
              (bin.bin_code || "").toLowerCase().includes(location),
          ))
      )
    })
    .sort((a, b) => {
      const tie =
        a.name.localeCompare(b.name, undefined, { numeric: true }) || a.sku.localeCompare(b.sku)
      if(filter.sort==="created_at"&&(!a.created_at||!b.created_at))return Number(!a.created_at)-Number(!b.created_at)||tie
      const comparison = filter.sort==="created_at"?(a.created_at||"").localeCompare(b.created_at||"")||tie:
        filter.sort === "quantity"
          ? quantity(a) - quantity(b) || tie
          : filter.sort === "location"
            ? stockLocation(a, warehouse).localeCompare(stockLocation(b, warehouse), undefined, {
                numeric: true,
              }) || tie
            : filter.sort === "status"
              ? stockState(a, warehouse).localeCompare(stockState(b, warehouse)) || tie
              : filter.sort === "sku"
                ? a.sku.localeCompare(b.sku, undefined, { numeric: true }) || tie
                : tie
      return filter.direction === "desc" ? -comparison : comparison
    })
}

export function stockLocation(product: StockProduct, warehouse: string) {
  return (
    product.locations
      .filter((bin) => !warehouse || !bin.warehouse_id || bin.warehouse_id === warehouse)
      .map(
        (bin) =>
          `${!warehouse && bin.warehouse_id ? `${bin.warehouse_id} · ` : ""}${bin.bin_code || "Unlabelled bin"} (${bin.qty}${bin.used_review ? " · recheck used count" : bin.used_qty ? ` · ${bin.used_qty} used` : ""})`,
      )
      .join(" · ") || "No bin assigned"
  )
}

export function stockEditWarehouse(product: StockProduct, selected?: string, home?: string | null) {
  return (
    selected ||
    product.locations.find((location) => location.qty > 0)?.warehouse_id ||
    product.locations[0]?.warehouse_id ||
    home ||
    "QLD"
  )
}

export function stockState(product: StockProduct, warehouse: string) {
  const qty = stockQuantity(product, warehouse)
  return qty === 0 ? "Out of stock" : qty <= product.reorder_level ? "Low stock" : "In stock"
}
