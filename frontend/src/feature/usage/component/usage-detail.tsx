import { ScrollView, View } from "react-native"
import { Body, Button, Card, Field, H3, Label, Row } from "component/ui"
import { spacing, useTheme } from "design/theme"
import type { Detail } from "feature/usage/model/type"
import { usageNumber as number } from "feature/usage/model/format"

type Props = {
  detail: Detail[]
  detailSearch: string
  onSearch: (value: string) => void
  page: number
  onPage: (page: number) => void
}
export function UsageDetail({ detail, detailSearch, onSearch, page, onPage }: Props) {
  const { colors } = useTheme()
  const rows = detail.slice((page - 1) * 30, page * 30)
  return (
    <Card style={{ gap: spacing.md }}>
      <H3>All rig / material detail</H3>
      <Field
        label="Filter detail"
        value={detailSearch}
        onChangeText={onSearch}
        placeholder="Rig, material or SKU"
      />
      <Label>
        Each line is a separate material and unit. Returns can exceed issues within the selected
        period.
      </Label>
      <ScrollView horizontal contentContainerStyle={{ minWidth: "100%" }}>
        <ScrollView
          nestedScrollEnabled
          style={{ minWidth: 820, maxHeight: 520 }}
          stickyHeaderIndices={[0]}
        >
          <Row
            style={{
              padding: spacing.sm,
              backgroundColor: colors.surfaceTertiary,
            }}
          >
            <Label style={{ width: 130 }}>Rig</Label>
            <Label style={{ flex: 1 }}>Material / SKU</Label>
            {["Issued", "Returned", "Net", "Unit"].map((label) => (
              <Label key={label} style={{ width: 90 }}>
                {label}
              </Label>
            ))}
          </Row>
          {rows.map((value) => (
            <Row
              key={`${value.rig_id}:${value.product_id}:${value.unit}`}
              style={{
                padding: spacing.sm,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
              }}
            >
              <Body style={{ width: 130 }}>{value.rig}</Body>
              <View style={{ flex: 1, minWidth: 250 }}>
                <Body>{value.name}</Body>
                <Label>{value.sku}</Label>
              </View>
              {[value.issued, value.returned, value.net, value.unit].map((entry, index) => (
                <Body key={index} style={{ width: 90 }}>
                  {typeof entry === "number" ? number(entry) : entry}
                </Body>
              ))}
            </Row>
          ))}
        </ScrollView>
      </ScrollView>
      <Row
        style={{
          flexWrap: "wrap",
          justifyContent: "space-between",
        }}
      >
        <Button
          title="Previous"
          variant="secondary"
          disabled={page === 1}
          onPress={() => onPage(page - 1)}
        />
        <Body>
          Page {page} · {detail.length} lines
        </Body>
        <Button
          title="Next"
          variant="secondary"
          disabled={page * 30 >= detail.length}
          onPress={() => onPage(page + 1)}
        />
      </Row>
    </Card>
  )
}
