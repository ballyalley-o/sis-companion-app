import { auditDate } from "component/table/record-controls"
import type { Sort } from "component/table/sort"
import { SortHeader } from "component/table/sort-header"
import { Button } from "component/ui"
import { useTableStyle } from "design/table"
import { useTheme } from "design/theme"
import {
  StockProduct,
  stockLocation,
  stockQuantity,
  stockState,
} from "feature/product/model/stock-list"
import { useState } from "react"
import { useAuth } from "state/auth"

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
  const { frame, table, header, cell } = useTableStyle()
  const { colors } = useTheme()
  const [enabled, setEnabled] = useState(false)
  const admin = useAuth().user?.role === "admin"
  const audit = admin && enabled
  return (
    <>
      {admin && (
        <div style={{ alignSelf: "flex-end" }}>
          <Button
            compact
            title={enabled ? "Hide audit dates" : "Audit dates"}
            variant="ghost"
            onPress={() => setEnabled(!enabled)}
          />
        </div>
      )}
      <div data-testid="stock-table-scroll" style={{ ...frame, maxHeight: "100%", minHeight: 0 }}>
        <table
          className="sis-grid"
          aria-label="Warehouse stock"
          style={{ ...table, minWidth: 720 }}
        >
          <thead>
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
                    ...header,
                    width: audit ? undefined : ["30%", "15%", "27%", "13%", "15%"][index],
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
              {audit && <th style={header}>Created / updated</th>}
            </tr>
          </thead>
          <tbody>
            {products.map((product) => {
              const qty = stockQuantity(product, warehouse)
              const tone =
                qty === 0
                  ? colors.error
                  : qty <= product.reorder_level
                  ? colors.warning
                  : colors.success
              return (
                <tr
                  key={product.id}
                  onClick={() => onOpen(product)}
                  style={{ cursor: "pointer" }}
                  data-testid={`product-row-${product.sku}`}
                >
                  <td style={cell}>
                    <button
                      style={{
                        background: "none",
                        border: 0,
                        padding: 0,
                        font: "inherit",
                        fontWeight: 700,
                        textAlign: "left",
                        color: colors.info,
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
                  <td style={cell}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 12,
                        fontWeight: 600,
                        color: tone,
                      }}
                    >
                      <span
                        aria-hidden
                        style={{ width: 6, height: 6, borderRadius: "50%", background: tone }}
                      />
                      {stockState(product, warehouse)}
                    </span>
                  </td>
                  {audit && (
                    <td style={cell}>
                      {auditDate(product, "created_at")}
                      <br />
                      {auditDate(product, "updated_at")}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
