import { warehouseOptions } from "config/warehouse"
import { StockFilter } from "feature/product/component/stock-filter"
import { StockTable } from "feature/product/component/stock-table"
import {
  StockProduct,
  initialStockFilter,
  selectStock,
  stockLocation,
  stockQuantity,
  stockEditWarehouse,
} from "feature/product/model/stock-list"
import { HelpLink } from "component/help-link"
import { isRegionalManager, isStaff, useAuth } from "state/auth"
import { PATH } from "route/path"
import { useEffect, useState } from "react"
import {
  FlatList,
  RefreshControl,
  TextInput,
  Pressable,
  useWindowDimensions,
  View,
} from "react-native"
import { Redirect, useRouter, type Href } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useApi } from "lib/hook"
import { usesNativeTab } from "config/navigation"
import { CommonItems, DidYouMean } from "component/suggest"
import {
  Body,
  Button,
  Card,
  ChipRow,
  EmptyState,
  ErrorState,
  H1,
  Icon,
  IconButton,
  Label,
  Loading,
  Mono,
  Row,
  StatusPill,
} from "component/ui"
import { fonts, makeStyles, radius, spacing, useTheme } from "design/theme"

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: {
    backgroundColor: c.surface,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: spacing.lg,
    backgroundColor: c.surfaceTertiary,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: c.border,
    paddingHorizontal: spacing.md,
    height: 56,
    gap: spacing.sm,
  },
  input: { flex: 1, color: c.onSurface, fontFamily: fonts.text, fontSize: 17, height: 56 },
}))

export default function Stock({ management = false }: { management?: boolean } = {}) {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { user } = useAuth()
  const [wh, setWh] = useState<string>("")
  const [text, setText] = useState("")
  const [q, setQ] = useState("")
  useEffect(() => {
    const t = setTimeout(() => setQ(text), 300)
    return () => clearTimeout(t)
  }, [text])
  const effWh = isRegionalManager(user) ? user.warehouse_id! : wh
  const res = useApi<StockProduct[]>(
    `/products?q=${encodeURIComponent(q)}${effWh ? `&warehouse_id=${effWh}` : ""}`,
  )
  const mode = useApi<{ provider: string }>("/inventory-mode")
  const mobile = useWindowDimensions().width < 1000
  const [filterOpen, setFilterOpen] = useState(false)
  const [filter, setFilter] = useState(initialStockFilter)
  const filtered = selectStock(res.data || [], effWh, filter)
  const openProduct = (product: StockProduct) =>
    router.push({
      pathname: management ? PATH.STOCK_EDIT : PATH.PRODUCT_DETAIL,
      params: {
        id: product.id,
        ...(management
          ? { wh: stockEditWarehouse(product, effWh, user?.warehouse_id) }
          : effWh
            ? { wh: effWh }
            : {}),
      },
    })
  const [expanded, setExpanded] = useState<string | null>(null)
  const bottomChrome = usesNativeTab ? insets.bottom : 0

  if (management && !isStaff(user)) return <Redirect href={PATH.TAB_STOCK} />
  return (
    <View style={s.root} testID="stock-screen">
      <View style={[s.header, { paddingTop: insets.top + spacing.sm }]}>
        <Row style={{ paddingHorizontal: spacing.lg, justifyContent: "space-between" }}>
          <Row>
            {management && (
              <IconButton
                testID="stock-manage-back"
                icon="arrow-left"
                onPress={() =>
                  router.canGoBack() ? router.back() : router.replace(PATH.TAB_STOCK)
                }
              />
            )}
            <H1>{management ? "Manage stock" : "Stock"}</H1>
          </Row>
          <Row>
            <HelpLink />
            <IconButton
              testID="stock-scan-button"
              icon="qrcode-scan"
              onPress={() => router.push(PATH.SCAN)}
            />
          </Row>
        </Row>
        {management && (
          <Body style={{ paddingHorizontal: spacing.lg }}>
            Add products, receive stock, or select a product below to edit its quantity and
            locations.
          </Body>
        )}
        {isStaff(user) && mode.data?.provider === "internal" && (
          <Row style={{ paddingHorizontal: spacing.lg, flexWrap: "wrap" }}>
            {!management && (
              <Button
                testID="stock-manage-open"
                title="Manage stock"
                icon="package-variant"
                variant="secondary"
                onPress={() => router.push(PATH.STOCK_MANAGE as Href)}
              />
            )}
            {management && (
              <>
                <Button
                  title="Receive stock"
                  variant="secondary"
                  onPress={() => router.push(PATH.RECEIVE)}
                />
                <Button
                  title="Bin location"
                  variant="ghost"
                  onPress={() => router.push(PATH.BIN)}
                />
              </>
            )}
            <Button
              title="Add product"
              icon="plus"
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: PATH.STOCK_EDIT,
                  params: { wh: effWh || user?.warehouse_id || "QLD" },
                })
              }
            />
            <Button
              title="Export Excel"
              icon="file-excel"
              variant="ghost"
              onPress={() => router.push(PATH.EXPORT)}
            />
          </Row>
        )}
        <View style={s.search}>
          <Icon name="magnify" size={24} color={colors.muted} />
          <TextInput
            testID="stock-search-input"
            style={s.input}
            value={text}
            onChangeText={setText}
            placeholder="Search SKU, name or description"
            placeholderTextColor={colors.muted}
            autoCapitalize="characters"
            returnKeyType="search"
          />
          {!!text && (
            <IconButton testID="stock-search-clear" icon="close" onPress={() => setText("")} />
          )}
        </View>
        {!isRegionalManager(user) ? (
          <ChipRow
            testIDPrefix="stock-wh"
            value={wh}
            onChange={setWh}
            options={[{ label: "All warehouses", value: "" }, ...warehouseOptions]}
          />
        ) : (
          <Label style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}>
            {effWh} warehouse
          </Label>
        )}
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.md }}>
          {mobile ? (
            <Button
              title={filterOpen ? "Hide filters" : "Filters & sort"}
              testID="stock-filter-toggle"
              icon="filter-variant"
              variant="ghost"
              onPress={() => setFilterOpen(!filterOpen)}
            />
          ) : (
            <Label>Filters & sort</Label>
          )}
          {(!mobile || filterOpen) && (
            <StockFilter
              value={filter}
              onChange={setFilter}
              onReset={() => {
                setFilter(initialStockFilter)
                setText("")
                setWh("")
              }}
            />
          )}
          <Label>
            {filtered.length} of {res.data?.length || 0} products
          </Label>
        </View>
      </View>
      {res.isLoading ? (
        <Loading />
      ) : res.isError ? (
        <ErrorState message={(res.error as Error).message} onRetry={res.refetch} />
      ) : (
        <FlatList
          data={mobile ? filtered : []}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: spacing.lg,
            gap: spacing.md,
            paddingBottom: bottomChrome + spacing.xl,
          }}
          refreshControl={
            <RefreshControl
              tintColor={colors.brandPrimary}
              refreshing={res.isRefetching}
              onRefresh={() => {
                void res.refetch()
              }}
            />
          }
          ListHeaderComponent={
            !mobile ? (
              <StockTable
                products={filtered}
                warehouse={effWh}
                onOpen={openProduct}
                sort={{ key: filter.sort, direction: filter.direction }}
                onSort={(value) =>
                  setFilter({ ...filter, sort: value.key, direction: value.direction })
                }
              />
            ) : !q && effWh ? (
              <View style={{ marginBottom: spacing.sm }}>
                <CommonItems
                  wh={effWh}
                  onPick={(p) =>
                    router.push({ pathname: PATH.PRODUCT_DETAIL, params: { id: p.id, wh: effWh } })
                  }
                />
              </View>
            ) : (res.data?.length ?? 0) < 3 ? (
              <DidYouMean
                q={q}
                wh={effWh}
                show
                onPick={(t) => setText(t)}
                testID="stock-did-you-mean"
              />
            ) : undefined
          }
          ListEmptyComponent={
            filtered.length === 0 ? (
              <EmptyState
                icon="package-variant-remove"
                title="No products found"
                text="Try another search or reset your filters"
              />
            ) : undefined
          }
          renderItem={({ item: p }) => {
            const total = stockQuantity(p, effWh)
            const low = total <= p.reorder_level
            if (mobile) {
              const key = `${effWh}:${p.id}`
              const isExpanded = expanded === key
              return (
                <Card testID={`product-card-${p.sku}`} style={{ gap: spacing.md }}>
                  <Pressable
                    testID={`product-toggle-${p.sku}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${isExpanded ? "Collapse" : "Expand"} ${p.sku}`}
                    accessibilityState={{ expanded: isExpanded }}
                    onPress={() => setExpanded(isExpanded ? null : key)}
                    style={{ minHeight: 48, gap: spacing.sm }}
                  >
                    <Row style={{ alignItems: "flex-start" }}>
                      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                        <Body
                          numberOfLines={2}
                          style={{ color: colors.onSurface, fontWeight: "700" }}
                        >
                          {p.name}
                        </Body>
                        <Mono numberOfLines={1}>{p.sku}</Mono>
                      </View>
                      <View style={{ alignItems: "flex-end", gap: 4 }}>
                        <Body
                          style={{
                            fontWeight: "800",
                            color: low ? colors.error : colors.onSurface,
                          }}
                        >
                          {total} {p.unit}
                        </Body>
                        {low && (
                          <StatusPill status="low" label={total === 0 ? "Out of stock" : "Low"} />
                        )}
                      </View>
                      <Icon
                        name={isExpanded ? "chevron-up" : "chevron-down"}
                        size={22}
                        color={colors.muted}
                      />
                    </Row>
                  </Pressable>
                  {isExpanded && (
                    <View
                      testID={`product-expanded-${p.sku}`}
                      style={{
                        gap: spacing.md,
                        borderTopWidth: 1,
                        borderTopColor: colors.border,
                        paddingTop: spacing.md,
                      }}
                    >
                      {!!p.description && <Body>{p.description}</Body>}
                      <Label>{stockLocation(p, effWh)}</Label>
                      <Button
                        title={management ? "Edit stock" : "View product"}
                        variant="secondary"
                        onPress={() => openProduct(p)}
                      />
                    </View>
                  )}
                </Card>
              )
            }
            return null
          }}
        />
      )}
    </View>
  )
}
