import { auditDate } from "component/table/record-controls"
import type { Sort } from "component/table/sort"
import { SortHeader } from "component/table/sort-header"
import { Button, StatusPill } from "component/ui"
import { warehouseLabel } from "config/warehouse"
import { useTableStyle } from "design/table"
import { useTheme } from "design/theme"
import { dispatchLabel, orderAttention, orderTitle } from "feature/order/model/order-list"
import { fmtDate } from "lib/hook"
import { Order, orderStatus } from "lib/type/order"
import { useState } from "react"
import { useAuth } from "state/auth"

export function OrderTable({
  orders,
  onOpen,
  onChangeStatus,
  sort,
  onSort,
}: {
  sort?: Sort
  onSort?: (value: Sort) => void
  orders: Order[]
  onOpen: (order: Order) => void
  onChangeStatus?: (order: Order) => void
}) {
  const { frame, table, header, cell } = useTableStyle()
  const { colors } = useTheme()
  const secondary = { color: colors.muted, fontSize: 12, marginTop: 2 }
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
      <div data-testid="order-table-scroll" style={{ ...frame, maxHeight: "65vh" }}>
        <table className="sis-grid" aria-label="Order" style={{ ...table, minWidth: 1000 }}>
          <thead>
            <tr>
              {[
                "Order number",
                "Customer / rig",
                "Warehouse",
                "Dispatch",
                "Status",
                "Totals",
                "Created",
              ].map((label, index) => (
                <th
                  key={label}
                  scope="col"
                  aria-sort={
                    sort?.key ===
                    [
                      "order_number",
                      "customer_name",
                      "warehouse_id",
                      "dispatch_type",
                      "status",
                      "total_item",
                      "created_at",
                    ][index]
                      ? sort.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  style={{
                    ...header,
                    width: audit
                      ? undefined
                      : ["18%", "18%", "10%", "11%", "17%", "13%", "13%"][index],
                  }}
                >
                  {sort && onSort ? (
                    <SortHeader
                      label={label}
                      field={
                        [
                          "order_number",
                          "customer_name",
                          "warehouse_id",
                          "dispatch_type",
                          "status",
                          "total_item",
                          "created_at",
                        ][index]
                      }
                      sort={sort}
                      onSort={onSort}
                    />
                  ) : (
                    label
                  )}
                </th>
              ))}
              {audit && <th style={header}>Updated date</th>}
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id} data-testid={`order-row-${order.id}`}>
                <td style={cell}>
                  <button
                    onClick={() => onOpen(order)}
                    style={{
                      background: "none",
                      border: 0,
                      padding: 0,
                      font: "inherit",
                      fontSize: 14,
                      fontWeight: 800,
                      textAlign: "left",
                      color: colors.info,
                      cursor: "pointer",
                    }}
                  >
                    {orderTitle(order)}
                  </button>
                  <div style={secondary}>Manifest {order.manifest_id || "pending"}</div>
                </td>
                <td style={cell}>
                  <strong>
                    {order.customer_name}
                    {order.rig_number ? ` · ${order.rig_number}` : ""}
                  </strong>
                  <div style={secondary}>{order.representative_name}</div>
                </td>
                <td style={cell}>{warehouseLabel(order.warehouse_id)}</td>
                <td style={cell}>{dispatchLabel(order)}</td>
                <td style={cell}>
                  <button
                    data-testid={`order-status-${order.id}`}
                    aria-label={`Change status for ${orderTitle(order)}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      const open = onChangeStatus || onOpen
                      open(order)
                    }}
                    style={{
                      background: "none",
                      border: 0,
                      padding: 0,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <StatusPill status={order.status} label={orderStatus(order)} />
                    <span style={{ color: colors.muted, fontSize: 12 }}>Change ▾</span>
                  </button>
                  {orderAttention(order) && (
                    <div style={{ ...secondary, color: colors.error, fontWeight: 700 }}>
                      {orderAttention(order)}
                    </div>
                  )}
                </td>
                <td style={cell}>
                  {order.total_item} stock items
                  {!!order.manual_items?.length && (
                    <div style={secondary}>{order.manual_items.length} manual lines</div>
                  )}
                  <div style={secondary}>{order.total_pallet_stillage} pallet/stillage</div>
                </td>
                <td style={cell}>
                  {audit ? auditDate(order, "created_at") : fmtDate(order.created_at)}
                </td>
                {audit && <td style={cell}>{auditDate(order, "updated_at")}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
