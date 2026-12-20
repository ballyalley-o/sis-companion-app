import { SortHeader } from "component/table/sort-header"
import type { Sort } from "component/table/sort"
import type { ReactNode } from "react"
import { ScrollView, View } from "react-native"
import { Label, Row } from "component/ui"
import { useTheme } from "design/theme"

export type RecordColumn<T> = {
  label: string
  sortKey?: string
  width: number
  render: (row: T) => ReactNode
}
export type RecordTableProps<T> = {
  sort?: Sort
  onSort?: (value: Sort) => void
  label?: string
  columns: RecordColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  maxHeight: number
}

export function RecordTable<T>({
  columns,
  rows,
  rowKey,
  maxHeight,
  sort,
  onSort,
}: RecordTableProps<T>) {
  const { colors } = useTheme()
  const width = columns.reduce((sum, column) => sum + column.width, 0)
  return (
    <ScrollView horizontal>
      <ScrollView
        stickyHeaderIndices={[0]}
        style={{ width, maxHeight }}
        testID="equipment-table-scroll"
      >
        <Row style={{ gap: 0, backgroundColor: colors.surfaceTertiary }}>
          {columns.map((column) => (
            <View key={column.label} style={{ width: column.width, flexShrink: 0, padding: 10 }}>
              <>
                {column.sortKey && sort && onSort ? (
                  <SortHeader
                    label={column.label}
                    field={column.sortKey}
                    sort={sort}
                    onSort={onSort}
                  />
                ) : (
                  <Label>{column.label}</Label>
                )}
              </>
            </View>
          ))}
        </Row>
        {rows.map((row) => (
          <Row
            key={rowKey(row)}
            testID={`equipment-record-${rowKey(row)}`}
            style={{ gap: 0, alignItems: "stretch" }}
          >
            {columns.map((column) => (
              <View
                key={column.label}
                style={{
                  width: column.width,
                  flexShrink: 0,
                  padding: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                }}
              >
                {column.render(row)}
              </View>
            ))}
          </Row>
        ))}
      </ScrollView>
    </ScrollView>
  )
}
