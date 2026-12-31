import { useRecordControls } from "component/table/record-controls"
import { SortHeader } from "component/table/sort-header"
import { useTableStyle } from "design/table"
import type { RecordTableProps } from "./record-table"

export function RecordTable<T>(props: RecordTableProps<T>) {
  const { rowKey, maxHeight, sort, label = "Equipment record" } = props
  const {
    visible: rows,
    fields: columns,
    toolbar,
    pager,
    changeSort: onSort,
  } = useRecordControls(props)
  const { frame, table, header, cell } = useTableStyle()
  const minimum = columns.reduce((sum, column) => sum + column.width, 0)
  return (
    <>
      {toolbar}
      <div data-testid="equipment-table-scroll" style={{ ...frame, maxHeight }}>
        <table className="sis-grid" aria-label={label} style={{ ...table, minWidth: minimum }}>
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
                  aria-sort={
                    column.sortKey && sort?.key === column.sortKey
                      ? sort.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : column.sortKey
                      ? "none"
                      : undefined
                  }
                  style={header}
                >
                  {column.sortKey && sort && onSort ? (
                    <SortHeader
                      label={column.label}
                      field={column.sortKey}
                      sort={sort}
                      onSort={onSort}
                    />
                  ) : (
                    column.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} data-testid={`equipment-record-${rowKey(row)}`}>
                {columns.map((column) => (
                  <td key={column.label} style={{ ...cell, overflow: "hidden" }}>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "stretch",
                        minWidth: 0,
                        maxWidth: "100%",
                        overflow: "hidden",
                      }}
                    >
                      {column.render(row)}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pager}
    </>
  )
}
