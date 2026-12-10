import type { ReactNode } from "react"
import { ScrollView, View } from "react-native"
import { Label, Row } from "component/ui"
import { useTheme } from "design/theme"

export type RecordColumn<T> = { label: string; width: number; render: (row: T) => ReactNode }
export type RecordTableProps<T> = {
  columns: RecordColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  maxHeight: number
}

export function RecordTable<T>({ columns, rows, rowKey, maxHeight }: RecordTableProps<T>) {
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
              <Label>{column.label}</Label>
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
