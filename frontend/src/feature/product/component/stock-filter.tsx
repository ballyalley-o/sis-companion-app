import { Button, ChipRow, Field, Label, Row } from "component/ui"
import { spacing } from "design/theme"
import { StockFilter as Filter } from "feature/product/model/stock-list"
import { View } from "react-native"

export function StockFilter({
  value,
  onChange,
  onReset,
}: {
  value: Filter
  onChange: (filter: Filter) => void
  onReset: () => void
}) {
  return (
    <View style={{ gap: spacing.sm }} testID="stock-filter-tools">
      <ChipRow
        inset={0}
        testIDPrefix="stock-availability"
        value={value.availability}
        onChange={(availability) => onChange({ ...value, availability })}
        options={[
          { value: "all", label: "All stock" },
          { value: "available", label: "In stock" },
          { value: "low", label: "Low stock" },
          { value: "empty", label: "Out of stock" },
        ]}
      />
      <Row style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
        <View style={{ width: "100%" }}>
          <Field
            label="Filter by location"
            placeholder="Bin, yard or container"
            value={value.location}
            onChangeText={(location) => onChange({ ...value, location })}
          />
        </View>
        <View style={{ width: "100%", gap: spacing.sm }}>
          <Label>Sort by</Label>
          <ChipRow
            inset={0}
            testIDPrefix="stock-sort"
            value={value.sort}
            onChange={(sort) => onChange({ ...value, sort,direction:sort==="created_at"?"desc":"asc" })}
            options={[
              { value: "name", label: "Product name" },
              {value:"created_at",label:"Recently added"},{ value: "sku", label: "SKU" },
              { value: "location", label: "Location" },
              { value: "status", label: "Status" },
              { value: "quantity", label: "Quantity" },
            ]}
          />
        </View>
        <View style={{ width: "100%", gap: spacing.sm }}>
          <Label>Sort order</Label>
          <ChipRow<"asc" | "desc">
            inset={0}
            testIDPrefix="stock-direction"
            value={value.direction}
            onChange={(direction) => onChange({ ...value, direction })}
            options={[
              { value: "asc", label: "Ascending ↑" },
              { value: "desc", label: "Descending ↓" },
            ]}
          />
        </View>
        <Button title="Reset filters" variant="ghost" onPress={onReset} />
      </Row>
    </View>
  )
}
