import { SortHeader } from "component/table/sort-header"
import type { Sort } from "component/table/sort"
import { Order, orderStatus } from "lib/type/order"
import { fmtDate } from "lib/hook"
import { StatusPill } from "component/ui"
import { fonts, useTheme } from "design/theme"
import { dispatchLabel, orderAttention, orderTitle } from "feature/order/model/order-list"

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
  const { colors } = useTheme()
  const cell = {
    padding: "8px 12px",
    borderBottom: `1px solid ${colors.border}`,
    textAlign: "left" as const,
    verticalAlign: "top" as const,
    overflowWrap: "anywhere" as const,
  }
  const secondary = { color: colors.muted, fontSize: 12, marginTop: 5 }
  return (
    <div
      data-testid="order-table-scroll"
      style={{ width: "100%", overflow: "auto", maxHeight: "65vh" }}
    >
      <table
        aria-label="Order"
        style={{
          width: "100%",
          minWidth: 1000,
          tableLayout: "fixed",
          borderCollapse: "collapse",
          fontFamily: `${fonts.text}, sans-serif`,
          fontSize: 14,
          color: colors.onSurface,
        }}
      >
        <thead style={{ background: colors.surfaceTertiary }}>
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
                  ...cell,
                  position: "sticky",
                  top: 0,
                  zIndex: 1,
                  background: colors.surfaceTertiary,
                  whiteSpace: "nowrap",
                  width: ["18%", "18%", "10%", "11%", "17%", "13%", "13%"][index],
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
                    fontSize: 16,
                    fontWeight: 800,
                    color: colors.onSurface,
                    textAlign: "left",
                    textDecoration: "underline",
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
              <td style={cell}>{order.warehouse_id}</td>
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
                    padding: 4,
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
              <td style={cell}>{fmtDate(order.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
