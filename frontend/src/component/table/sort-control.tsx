import { useState } from "react"
import { View } from "react-native"
import { Button, ChipRow, H3, Label, Row, Sheet } from "component/ui"
import type { Sort } from "./sort"

export function SortControl({
  value,
  onChange,
  options,
  prefix,
}: {
  value: Sort
  onChange: (value: Sort) => void
  options: { value: string; label: string }[]
  prefix: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button title="Sort" icon="sort" variant="ghost" onPress={() => setOpen(true)} />
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        header={
          <Row>
            <H3>Sort list</H3>
            <Button title="Close" variant="ghost" onPress={() => setOpen(false)} />
          </Row>
        }
      >
        <View style={{ gap: 12 }}>
          <Label>Sort by</Label>
          <ChipRow
            testIDPrefix={`${prefix}-sort`}
            value={value.key}
            options={options}
            onChange={(key) => onChange({ ...value, key, direction:key==="created_at"?"desc":value.direction })}
          />
          <ChipRow
            testIDPrefix={`${prefix}-direction`}
            value={value.direction}
            options={[
              { value: "asc", label: "Ascending" },
              { value: "desc", label: "Descending" },
            ]}
            onChange={(direction) => onChange({ ...value, direction: direction as "asc" | "desc" })}
          />
        </View>
      </Sheet>
    </>
  )
}
