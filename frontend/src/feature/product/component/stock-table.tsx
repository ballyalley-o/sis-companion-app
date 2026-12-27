import { SortHeader } from "component/table/sort-header"
import type { Sort } from "component/table/sort"
import { Pressable, ScrollView, View } from "react-native"
import { Body, Label, Row } from "component/ui"
import { StockProduct, stockLocation, stockQuantity } from "feature/product/model/stock-list"
import { spacing, useTheme } from "design/theme"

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
  return (
    <ScrollView stickyHeaderIndices={[0]}>
      <Row style={{ padding: spacing.md, backgroundColor: colors.surfaceTertiary }}>
        <Label style={{ flex: 2 }}>Product / SKU</Label>
        <Label style={{ flex: 2 }}>Location</Label>
        <Label style={{ flex: 1 }}>Available</Label>
      </Row>
      {products.map((product) => (
        <Pressable
          key={product.id}
          accessibilityRole="button"
          accessibilityLabel={`View ${product.name}`}
          onPress={() => onOpen(product)}
          style={{ padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border }}
        >
          <Row>
            <View style={{ flex: 2 }}>
              <Body>{product.name}</Body>
              <Label>{product.sku}</Label>
            </View>
            <Body style={{ flex: 2 }}>{stockLocation(product, warehouse)}</Body>
            <Body style={{ flex: 1 }}>
              {stockQuantity(product, warehouse)} {product.unit}
            </Body>
          </Row>
        </Pressable>
      ))}
    </ScrollView>
  )
}
