import { SortHeader } from "component/table/sort-header"
import type { Sort } from "component/table/sort"
import { StockProduct, stockLocation, stockQuantity } from "feature/product/model/stock-list"
import { fonts, useTheme } from "design/theme"

export function StockTable({
  products,
  warehouse,
  onOpen,
  sort,
  onSort,
}: {
  sort?: Sort
  onSort?: (value: Sort) => void
  products: StockProduct[]
  warehouse: string
  onOpen: (product: StockProduct) => void
}) {
  const { colors } = useTheme()
  const cell = {
    padding: "8px 12px",
    borderBottom: `1px solid ${colors.border}`,
    textAlign: "left" as const,
    verticalAlign: "top" as const,
    overflowWrap: "anywhere" as const,
  }
  return (
    <div
      data-testid="stock-table-scroll"
      style={{ width: "100%", overflow: "auto", maxHeight: "65vh" }}
    >
      <table
        aria-label="Warehouse stock"
        style={{
          width: "100%",
          borderCollapse: "collapse",
          tableLayout: "fixed",
          color: colors.onSurface,
          fontFamily: `${fonts.text}, sans-serif`,
          fontSize: 14,
        }}
      >
        <thead style={{ background: colors.surfaceTertiary }}>
          <tr>
            {["Product", "SKU", "Location", "Available", "Status"].map((label, index) => (
              <th
                key={label}
                scope="col"
                aria-sort={
                  sort?.key === ["name", "sku", "location", "quantity", "status"][index]
                    ? sort.direction === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
                style={{
                  ...cell,
                  position: "sticky",
                  top: 0,
                  zIndex: 1,
                  background: colors.surfaceTertiary,
                  width: ["30%", "15%", "27%", "13%", "15%"][index],
                }}
              >
                {sort && onSort ? (
                  <SortHeader
                    label={label}
                    field={["name", "sku", "location", "quantity", "status"][index]}
                    sort={sort}
                    onSort={onSort}
                  />
                ) : (
                  label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {products.map((product) => {
            const qty = stockQuantity(product, warehouse)
            return (
              <tr key={product.id} data-testid={`product-row-${product.sku}`}>
                <td style={cell}>
                  <button
                    onClick={() => onOpen(product)}
                    style={{
                      background: "none",
                      border: 0,
                      padding: 0,
                      color: colors.onSurface,
                      font: "inherit",
                      fontWeight: 700,
                      textAlign: "left",
                      textDecoration: "underline",
                      cursor: "pointer",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {product.name}
                  </button>
                </td>
                <td style={{ ...cell, overflowWrap: "anywhere" }}>{product.sku}</td>
                <td style={cell}>{stockLocation(product, warehouse)}</td>
                <td style={cell}>
                  {qty} {product.unit}
                </td>
                <td
                  style={{
                    ...cell,
                    color: qty <= product.reorder_level ? colors.error : colors.onSurface,
                  }}
                >
                  {qty === 0
                    ? "Out of stock"
                    : qty <= product.reorder_level
                      ? "Low stock"
                      : "In stock"}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
