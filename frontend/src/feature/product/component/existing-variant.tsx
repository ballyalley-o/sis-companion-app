import { useState } from "react"
import { Pressable, View } from "react-native"
import { useRouter } from "expo-router"
import { Body, Card, ErrorState, H3, Icon, Label, Loading } from "component/ui"
import { spacing, useTheme } from "design/theme"
import { useApi } from "lib/hook"
import { PATH } from "route/path"
import type { ProductRecord, VariantSummary } from "feature/product/model/type"

function ExistingVariantDetail({
  variant,
  warehouse,
  disabled,
}: {
  variant: VariantSummary
  warehouse: string
  disabled: boolean
}) {
  const router = useRouter()
  const { colors } = useTheme()
  const detail = useApi<ProductRecord>(`/products/${variant.id}`)
  const product = detail.data
  return (
    <View
      style={{ gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}
      testID={`existing-variant-detail-${variant.id}`}
    >
      {detail.isLoading ? (
        <Loading text="Loading variant…" />
      ) : detail.isError ? (
        <ErrorState message={detail.error.message} onRetry={detail.refetch} />
      ) : (
        product && (
          <>
            <Body style={{ fontSize: 13, lineHeight: 18 }}>{product.name}</Body>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
              <Label>Unit: {product.unit}</Label>
              <Label>
                Reorder at: {product.reorder_level} {product.unit}
              </Label>
            </View>
            {!!product.description && (
              <Body style={{ fontSize: 13, lineHeight: 18 }}>{product.description}</Body>
            )}
            {(product.locations || []).map((location) => (
              <Body
                key={`${location.warehouse_id}:${location.bin_id}`}
                style={{ fontSize: 13, lineHeight: 18 }}
              >
                {location.warehouse_id} · {location.bin_code || location.bin_id} · {location.qty}{" "}
                {product.unit} on hand
              </Body>
            ))}
            {!product.locations?.length && (
              <Body style={{ fontSize: 13 }}>No stock locations recorded.</Body>
            )}
            <Pressable
              testID={`existing-variant-edit-${variant.id}`}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${variant.variant_value} · ${variant.sku}`}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() =>
                router.push({
                  pathname: PATH.STOCK_EDIT,
                  params: { id: variant.id, wh: warehouse, variant: "0" },
                })
              }
              style={{
                alignSelf: "flex-start",
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                minHeight: 44,
                opacity: disabled ? 0.5 : 1,
              }}
            >
              <Icon name="pencil-outline" size={16} color={colors.onSurface} />
              <Body style={{ fontSize: 13, fontWeight: "700" }}>Edit</Body>
            </Pressable>
          </>
        )
      )}
    </View>
  )
}

export function ExistingVariant({
  variants,
  warehouse,
  disabled = false,
}: {
  variants: VariantSummary[]
  warehouse: string
  disabled?: boolean
}) {
  const { colors } = useTheme()
  const [expanded, setExpanded] = useState<string | null>(null)
  if (!variants.length) return null
  return (
    <Card style={{ gap: spacing.sm }} testID="existing-variant-list">
      <H3>Existing variants · {variants.length}</H3>
      <Body style={{ fontSize: 13 }}>
        Expand to view details. Choose Edit to change an existing variant.
      </Body>
      {variants.map((variant) => (
        <View key={variant.id} style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
          <Pressable
            testID={`existing-variant-toggle-${variant.id}`}
            accessibilityRole="button"
            accessibilityLabel={`${expanded === variant.id ? "Collapse" : "Expand"} ${variant.variant_value} · ${variant.sku}`}
            accessibilityState={{ expanded: expanded === variant.id }}
            onPress={() => setExpanded(expanded === variant.id ? null : variant.id)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              minHeight: 44,
              gap: spacing.sm,
              paddingVertical: spacing.sm,
            }}
          >
            <Body style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: "700" }}>
              {variant.variant_value || variant.name}
            </Body>
            <Body style={{ flexShrink: 1, fontSize: 12 }}>{variant.sku}</Body>
            <Icon
              name={expanded === variant.id ? "chevron-up" : "chevron-down"}
              size={18}
              color={colors.muted}
            />
          </Pressable>
          {expanded === variant.id && (
            <ExistingVariantDetail
              key={variant.id}
              variant={variant}
              warehouse={warehouse}
              disabled={disabled}
            />
          )}
        </View>
      ))}
    </Card>
  )
}
