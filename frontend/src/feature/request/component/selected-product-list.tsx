import { Body, Card, H3, IconButton, Label, Row, Stepper } from "component/ui"
import { spacing, useTheme } from "design/theme"
import { RequestTotal } from "feature/request/component/request-total"
import { ReturnBin } from "feature/request/component/return-bin"
import { RequestLine } from "feature/request/model/draft"
import { View } from "react-native"

export function SelectedProductList({
  lines,
  warehouse,
  type,
  onChange,
  approvedLines = [],
}: {
  lines: RequestLine[]
  warehouse: string
  type: "take" | "return"
  approvedLines?: { product_id: string; bin_id: string; qty: number }[]
  onChange: (lines: RequestLine[]) => void
}) {
  const { colors } = useTheme()
  return (
    <Card style={{ gap: spacing.md }} testID="request-selected-products">
      <H3>Selected products · {warehouse}</H3>
      <RequestTotal lines={lines} />
      {!lines.length && (
        <Body>
          No products selected for {warehouse}. Use common items or search below to add a product.
        </Body>
      )}
      {lines.map((line, index) => {
        const approved =
          approvedLines.find(
            (row) => row.product_id === line.product_id && row.bin_id === line.bin_id
          )?.qty || 0
        return (
          <View
            key={`${line.product_id}:${line.bin_id}`}
            testID={`request-line-${line.sku}`}
            style={{
              gap: spacing.sm,
              paddingVertical: spacing.sm,
              borderTopWidth: 1,
              borderTopColor: colors.border,
            }}
          >
            <Row style={{ flexWrap: "wrap" }}>
              <Row
                style={{
                  flexGrow: 1,
                  flexBasis: 300,
                  minWidth: 0,
                  flexShrink: 1,
                  alignItems: "flex-start",
                }}
              >
                <Label>{index + 1}.</Label>
                <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
                  <Body style={{ fontWeight: "800", color: colors.onSurface }}>{line.name}</Body>
                  <Label>
                    {line.sku} · {line.unit} · Bin {line.bin_code}
                  </Label>
                  <Body>
                    {line.avail} {line.unit} on hand
                    {line.used_review ? " · recheck used count" : line.used_qty ? ` · ${line.used_qty} used` : ""}
                    {approved > 0 && ` · ${approved} already approved`}
                  </Body>
                </View>
                <IconButton
                  testID={`request-line-remove-${line.sku}`}
                  icon="trash-can-outline"
                  onPress={() => onChange(lines.filter((_, i) => i !== index))}
                />
              </Row>
              <View
                style={{ gap: spacing.xs, flexGrow: 1, flexBasis: 180, minWidth: 0, flexShrink: 1 }}
              >
                <Body>Quantity ({line.unit})</Body>
                <Stepper
                  fullWidth
                  testID={`request-line-qty-${line.sku}`}
                  value={line.qty}
                  max={9999}
                  onChange={(qty) =>
                    onChange(lines.map((item, i) => (i === index ? { ...item, qty } : item)))
                  }
                />
              </View>
            </Row>
            {type === "return" && (
              <ReturnBin line={line} warehouse={warehouse} lines={lines} onChange={onChange} />
            )}
            {type === "take" && line.qty - approved > line.avail && (
              <Body style={{ color: colors.warning }}>
                Short by {line.qty - approved - line.avail} {line.unit}. Warehouse staff will review
                stock and arrange a purchase if needed.
              </Body>
            )}
          </View>
        )
      })}
    </Card>
  )
}
