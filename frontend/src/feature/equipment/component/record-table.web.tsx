import { fonts, useTheme } from "design/theme"
import type { RecordTableProps } from "./record-table"

export function RecordTable<T>({ columns, rows, rowKey, maxHeight }: RecordTableProps<T>) {
  const { colors } = useTheme()
  const minimum = columns.reduce((sum, column) => sum + column.width, 0)
  return (
    <div
      data-testid="equipment-table-scroll"
      style={{
        width: "100%",
        overflow: "auto",
        maxHeight,
        border: `1px solid ${colors.border}`,
        borderRadius: 3,
      }}
    >
      <table
        aria-label="Equipment record"
        style={{
          width: "100%",
          minWidth: minimum,
          tableLayout: "fixed",
          borderCollapse: "collapse",
          fontFamily: `${fonts.text}, sans-serif`,
          color: colors.onSurface,
          fontSize: 13,
        }}
      >
        <colgroup>
          {columns.map((column) => (
            <col key={column.label} style={{ width: `${(column.width / minimum) * 100}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.label}
                scope="col"
                style={{
                  position: "sticky",
                  top: 0,
                  zIndex: 1,
                  background: colors.surfaceTertiary,
                  padding: "10px 12px",
                  textAlign: "left",
                  fontSize: 11,
                  fontWeight: 700,
                  color: colors.muted,
                  borderBottom: `1px solid ${colors.border}`,
                }}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              data-testid={`equipment-record-${rowKey(row)}`}
              style={{ background: colors.surfaceSecondary }}
            >
              {columns.map((column) => (
                <td
                  key={column.label}
                  style={{
                    padding: "6px 12px",
                    height: 32,
                    verticalAlign: "middle",
                    borderBottom: `1px solid ${colors.divider}`,
                    overflow: "hidden",
                    overflowWrap: "anywhere",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "stretch", minWidth: 0, maxWidth: "100%", overflow: "hidden" }}>
                    {column.render(row)}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
