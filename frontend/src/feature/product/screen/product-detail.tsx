import { UsedCount } from "feature/product/component/used-count"
import { InventoryConversion } from "feature/conversion/component/inventory-conversion"
import { ConversionHistory } from "feature/conversion/component/conversion-history"
import { warehouseIds } from "config/warehouse"
import { VariantFamily } from "feature/product/component/variant-family"
import { DeleteCatalogue } from "component/delete-catalogue"
import { isStaff, useAuth } from "state/auth"
import { PATH } from "route/path"
import { ScrollView, View } from "react-native"
import { useRouter, type Href } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { fmtDate, useApi } from "lib/hook"
import {
  Body,
  Button,
  Card,
  ErrorState,
  H3,
  Header,
  Label,
  Loading,
  Mono,
  Row,
  StatusPill,
} from "component/ui"
import { makeStyles, spacing, useTheme } from "design/theme"

const useStyles = makeStyles((c) => ({ root: { flex: 1, backgroundColor: c.surface } }))

type DetailProps = {
  id: string
  wh?: string
  onClose?: () => void
  onVariant?: (variant: { id: string; sku: string; name: string }) => void
}

export function ProductDetail({ id, wh, onClose, onVariant }: DetailProps) {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const navigate = (href: Href) => {
    onClose?.()
    router.push(href)
  }
  const q = useApi<any>(`/products/${id}`)
  const mv = useApi<any[]>(`/movements?product_id=${id}${wh ? `&warehouse_id=${wh}` : ""}`)
  const { user } = useAuth()
  const mode = useApi<{ provider: string }>("/inventory-mode")
  const p = q.data

  return (
    <View style={s.root} testID="product-detail-screen">
      {!onClose && <Header title={p?.sku || "Product"} subtitle={p?.name} />}
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={(q.error as Error).message} onRetry={q.refetch} />
      ) : (
        p && (
          <ScrollView
            contentContainerStyle={{
              padding: spacing.lg,
              gap: spacing.md,
              paddingBottom: insets.bottom + spacing.xl,
            }}
          >
            <Card style={{ gap: spacing.sm }}>
              {!onClose && <H3>{p.name}</H3>}
              <Body>{p.description}</Body>
              {!!p.variant_group_name && (
                <Label>
                  {p.variant_group_name} · {p.variant_option}: {p.variant_value}
                </Label>
              )}
              {!!p.variants?.length && (
                <View style={{ gap: spacing.sm }}>
                  <Label>Choose variant</Label>
                  {p.variants.map((variant: any) => (
                    <Button
                      key={variant.id}
                      title={`${variant.variant_value} · ${variant.sku}`}
                      variant={variant.id === p.id ? "secondary" : "ghost"}
                      disabled={variant.id === p.id}
                      onPress={() =>
                        onVariant ? onVariant(variant) : router.replace({
                          pathname: PATH.PRODUCT_DETAIL,
                          params: { id: variant.id, ...(wh ? { wh } : {}) },
                        })
                      }
                    />
                  ))}
                </View>
              )}
              <Label>
                Reorder at {p.reorder_level} {p.unit}
              </Label>
              {isStaff(user) && mode.data?.provider === "internal" && (
                <Button
                  title="Edit product / bin stock"
                  variant="secondary"
                  onPress={() =>
                    navigate({
                      pathname: PATH.STOCK_EDIT,
                      params: { id: p.id, wh: wh || "QLD" },
                    })
                  }
                />
              )}
              <InventoryConversion
                kind="stock"
                item={p}
                warehouse={wh || user?.warehouse_id || "QLD"}
              />
              <ConversionHistory kind="stock" id={p.id} />
              <Row style={{ marginTop: spacing.sm }}>
                {warehouseIds.map((w) => (
                  <Card key={w} style={{ flex: 1, backgroundColor: colors.surfaceTertiary }}>
                    <Label>{w}</Label>
                    <Body
                      testID={`product-total-${w}`}
                      style={{
                        fontSize: 30,
                        fontWeight: "800",
                        color:
                          (p.totals[w] || 0) <= p.reorder_level ? colors.error : colors.onSurface,
                      }}
                    >
                      {p.totals[w] || 0}
                    </Body>
                  </Card>
                ))}
              </Row>
            </Card>
            {isStaff(user) && mode.data?.provider === "internal" && (
              <VariantFamily product={p} warehouse={wh} />
            )}
            <Label>Bin locations</Label>
            {p.locations
              .filter((l: any) => !wh || l.warehouse_id === wh)
              .map((l: any) => (
                <Card
                  key={l.bin_id}
                  testID={`product-location-${l.bin_code}`}
                  style={{ gap: spacing.md }}
                >
                  <Row style={{ justifyContent: "space-between" }}>
                    <View>
                      <Mono>{l.bin_code}</Mono>
                      <Label>{l.warehouse_id}</Label>
                    </View>
                    <Body style={{ fontSize: 26, fontWeight: "800", color: colors.onSurface }}>
                      {l.qty} {p.unit}
                    </Body>
                  </Row>
                  <UsedCount product={p.id} location={l} editable={isStaff(user) && mode.data?.provider === "internal"} />
                  <Button
                    testID={`product-map-${l.bin_code}`}
                    title="View on warehouse map"
                    icon="map-marker"
                    variant="ghost"
                    onPress={() =>
                      navigate({
                        pathname: PATH.WAREHOUSE_MAP,
                        params: { product_id: p.id, wh: l.warehouse_id, bin_id: l.bin_id },
                      })
                    }
                  />
                  <Row>
                    <Button
                      testID={`product-take-${l.bin_code}`}
                      title="Take"
                      icon="arrow-up-bold"
                      style={{ flex: 1 }}
                      disabled={l.qty <= 0}
                      onPress={() =>
                        navigate({
                          pathname: PATH.REQUEST_NEW,
                          params: {
                            type: "take",
                            wh: l.warehouse_id,
                            bin_id: l.bin_id,
                            product_id: p.id,
                          },
                        })
                      }
                    />
                    <Button
                      testID={`product-return-${l.bin_code}`}
                      title="Return"
                      icon="arrow-down-bold"
                      variant="secondary"
                      style={{ flex: 1 }}
                      onPress={() =>
                        navigate({
                          pathname: PATH.REQUEST_NEW,
                          params: {
                            type: "return",
                            wh: l.warehouse_id,
                            bin_id: l.bin_id,
                            product_id: p.id,
                          },
                        })
                      }
                    />
                  </Row>
                </Card>
              ))}
            {user?.role === "admin" && mode.data?.provider === "internal" && (
              <DeleteCatalogue
                kind="product"
                id={p.id}
                name={p.name}
                onDeleted={onClose ?? (() => router.replace(PATH.TAB_STOCK))}
              />
            )}
            <Label>Movement history</Label>
            <Button
              testID="product-full-history"
              title="Full stock history"
              icon="timeline-text-outline"
              variant="ghost"
              onPress={() => navigate({ pathname: PATH.HISTORY, params: { product_id: p.id } })}
            />
            <Card>
              {(mv.data || []).length === 0 ? (
                <Body>No movements yet.</Body>
              ) : (
                (mv.data || []).map((m) => (
                  <Row
                    key={m.id}
                    style={{
                      paddingVertical: spacing.sm,
                      borderBottomWidth: 1,
                      borderBottomColor: colors.divider,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Body style={{ color: colors.onSurface }}>
                        {m.bin_code} · {m.driller_name || m.user_name}
                        {m.rig_number ? ` · ${m.rig_number}` : ""}
                      </Body>
                      <Label>
                        {fmtDate(m.at)} ·{" "}
                        {m.type === "stock_location_removed"
                          ? "Product removed from bin"
                          : m.type.replaceAll("_", " ")}
                      </Label>
                    </View>
                    <StatusPill
                      status={m.delta < 0 ? "take" : "return"}
                      label={m.delta > 0 ? `+${m.delta}` : String(m.delta)}
                    />
                  </Row>
                ))
              )}
            </Card>
          </ScrollView>
        )
      )}
    </View>
  )
}
