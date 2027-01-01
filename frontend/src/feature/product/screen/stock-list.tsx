import { useFeatures } from "lib/feature"
import {PageNumber} from "component/table/page-number"
import { DetailDrawer } from "component/detail-drawer"
import { ProductDetail } from "feature/product/screen/product-detail"
import { HelpLink } from "component/help-link"
import { CommonItems, DidYouMean } from "component/suggest"
import {
  Body,
  Button,
  Card,
  ChipRow,
  EmptyState,
  ErrorState,
  H1,
  H3,
  Icon,
  IconButton,
  Label,
  Loading,
  Mono,
  Row,
  Sheet,
  StatusPill,
} from "component/ui"
import { usesNativeTab } from "config/navigation"
import { warehouseOptions } from "config/warehouse"
import { fonts, makeStyles, radius, spacing, useTheme } from "design/theme"
import { Redirect, useRouter, type Href } from "expo-router"
import { StockFilter } from "feature/product/component/stock-filter"
import { StockTable } from "feature/product/component/stock-table"
import {
  StockProduct,
  initialStockFilter,
  selectStock,
  stockEditWarehouse,
  stockLocation,
  stockQuantity,
} from "feature/product/model/stock-list"
import { useApi } from "lib/hook"
import { useEffect, useState } from "react"
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { PATH } from "route/path"
import { isRegionalManager, isStaff, useAuth } from "state/auth"

const useStyles = makeStyles((c, d) => ({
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
    minWidth: 0,
    backgroundColor: c.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.borderStrong,
    paddingHorizontal: spacing.md,
    height: d.field,
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    color: c.onSurface,
    fontFamily: fonts.text,
    fontSize: d.input,
    height: d.field,
  },
}))

export default function Stock({ management = false }: { management?: boolean } = {}) {
  const features = useFeatures()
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
    `/products?q=${encodeURIComponent(q)}${effWh ? `&warehouse_id=${effWh}` : ""}`
  )
  const mode = useApi<{ provider: string }>("/inventory-mode")
  const { width, height } = useWindowDimensions()
  const mobile = width < 1000
  const [filterOpen, setFilterOpen] = useState(false)
  const [filter, setFilter] = useState(initialStockFilter)
  const active =
    filter.availability !== "all" ||
    !!filter.location.trim() ||
    filter.sort !== "name" ||
    filter.direction !== "asc"
  const filtered = selectStock(res.data || [], effWh, filter)
  const scope=JSON.stringify([filter,effWh,q])
  const [cursor,setCursor]=useState({scope,page:1})
  const pages=Math.ceil(filtered.length/30)
  const page=cursor.scope===scope?Math.max(1,Math.min(cursor.page,pages)):1
  const visible=filtered.slice((page-1)*30,page*30)
  const pager=<PageNumber page={page} pages={pages} onChange={page=>setCursor({scope,page})}/>
  const [detail, setDetail] = useState<Pick<StockProduct, "id" | "sku" | "name"> | null>(null)
  const closeDetail = () => setDetail(null)
  const openProduct = (product: StockProduct) => {
    if (!mobile && !management) {
      setDetail(product)
      return
    }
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
  }
  const [expanded, setExpanded] = useState<string | null>(null)
  const bottomChrome = usesNativeTab ? insets.bottom : 0

  if (management && !isStaff(user)) return <Redirect href={PATH.TAB_STOCK} />
  return (
    <View style={s.root} testID="stock-screen">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0, flexShrink: 0, maxHeight: Math.max(128, height * 0.55) }}
        contentContainerStyle={[s.header, { paddingTop: insets.top + spacing.sm }]}
      >
        <View
          style={{
            flexDirection: mobile ? "column" : "row",
            gap: spacing.sm,
            alignItems: mobile ? "stretch" : "center",
            paddingHorizontal: spacing.lg,
          }}
        >
          <Row style={{ flexGrow: 1, justifyContent: "space-between" }}>
            <Row style={{ flexShrink: 1 }}>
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
              {mobile && isStaff(user) && mode.data?.provider === "internal" && (
                <IconButton
                  icon="file-excel"
                  label="Export Excel"
                  onPress={() => router.push(PATH.EXPORT)}
                />
              )}
              <HelpLink />
              <IconButton
                testID="stock-scan-button"
                icon="qrcode-scan"
                onPress={() => router.push(PATH.SCAN)}
              />
            </Row>
          </Row>
          {isStaff(user) && mode.data?.provider === "internal" && (
            <Row style={{ flexWrap: "wrap", flexShrink: 1, gap: spacing.xs }}>
              {!management && (
                <Button
                  testID="stock-manage-open"
                  title="Manage stock"
                  icon={width >= 360 ? "package-variant" : undefined}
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
              {features.enabled("add_product") && (<Button
                title="Add product"
                icon={width >= 360 ? "plus" : undefined}
                onPress={() =>
                  router.push({
                    pathname: PATH.STOCK_EDIT,
                    params: { wh: effWh || user?.warehouse_id || "QLD" },
                  })
                }
              />)}
              {!mobile && (
                <Button
                  title="Export Excel"
                  icon="file-excel"
                  variant="ghost"
                  onPress={() => router.push(PATH.EXPORT)}
                />
              )}
            </Row>
          )}
        </View>
        {management && (
          <Body style={{ paddingHorizontal: spacing.lg }}>
            Add products, receive stock, or select a product below to edit its quantity and
            locations.
          </Body>
        )}
        <View
          style={{
            paddingHorizontal: spacing.lg,
            gap: spacing.sm,
            flexDirection: mobile ? "column" : "row",
            alignItems: mobile ? "stretch" : "center",
          }}
        >
          <View style={[s.search, !mobile && { flex: 1 }]}>
            <Icon name="magnify" size={18} color={colors.muted} />
            <TextInput
              testID="stock-search-input"
              style={s.input}
              value={text}
              onChangeText={setText}
              accessibilityLabel="Search SKU, name or description"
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
              inset={0}
              testIDPrefix="stock-wh"
              value={wh}
              onChange={setWh}
              options={[
                { label: width < 380 ? "All" : "All warehouses", value: "" },
                ...warehouseOptions,
              ]}
            />
          ) : (
            <Label style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}>
              {effWh} warehouse
            </Label>
          )}
        </View>
        <Row style={{ paddingHorizontal: spacing.lg, justifyContent: "space-between" }}>
          <Label>
            {filtered.length} of {res.data?.length || 0} products
          </Label>
          <Button
            compact
            title={active ? "Filters & sort •" : "Filters & sort"}
            testID="stock-filter-toggle"
            icon="filter-variant"
            variant={active ? "secondary" : "ghost"}
            onPress={() => setFilterOpen(true)}
          />
        </Row>
        <Sheet
          visible={filterOpen}
          onClose={() => setFilterOpen(false)}
          header={<H3>Filters & sort</H3>}
          footer={
            <Button
              title={`Show results (${filtered.length})`}
              onPress={() => setFilterOpen(false)}
            />
          }
        >
          <StockFilter
            value={filter}
            onChange={setFilter}
            onReset={() => {
              setFilter(initialStockFilter)
              setText("")
              setWh("")
            }}
          />
        </Sheet>
      </ScrollView>
      {res.isLoading ? (
        <Loading />
      ) : res.isError ? (
        <ErrorState message={(res.error as Error).message} onRetry={res.refetch} />
      ) : !mobile && filtered.length > 0 ? (
        <View style={{ flex: 1, minHeight: 0, padding: spacing.lg }}>
          {pager}
          <StockTable
            products={visible}
            warehouse={effWh}
            onOpen={openProduct}
            sort={{ key: filter.sort, direction: filter.direction }}
            onSort={(value) =>
              setFilter({ ...filter, sort: value.key, direction: value.direction })
            }
          />
        </View>
      ) : (
        <FlatList
          data={visible}
          ListFooterComponent={pager}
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
            !mobile ? undefined : !q && effWh ? (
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
          }}
        />
      )}
      <DetailDrawer
        visible={!!detail}
        onClose={closeDetail}
        label="Product"
        title={detail?.name || ""}
        subtitle={detail?.sku || ""}
        scroll={false}
        testID="stock-product-drawer"
      >
        {detail && (
          <ProductDetail
            key={detail.id}
            id={detail.id}
            wh={effWh}
            onClose={closeDetail}
            onVariant={setDetail}
          />
        )}
      </DetailDrawer>
    </View>
  )
}
