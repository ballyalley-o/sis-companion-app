import { warehouseIds, warehouseLabel } from "config/warehouse"
import { StorageWorkspace } from "feature/storage/component/storage-workspace"
import { useEffect, useMemo, useRef, useState } from "react"
import type { ScrollViewInstance } from "react-native"
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native"
import { Redirect, useLocalSearchParams, useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { isStaff, isRegionalManager, useAuth } from "state/auth"
import { PATH } from "route/path"
import { useApi } from "lib/hook"
import {
  Body,
  Button,
  Card,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Header,
  Icon,
  Label,
  Loading,
  Mono,
} from "component/ui"
import { useTheme } from "design/theme"
import {
  locatorView,
  locatorViews,
  sectionView,
  bayNumbers,
  baySpan,
  bayLeft,
  binCode,
  binEmphasis,
  layoutSections,
  locateBin,
  rackOffset,
  detailWidth,
  type WarehouseLayout,
} from "lib/tool/warehouse-map"
import { formatText } from "util/format/format-text"

function Radar({ small = false }: { small?: boolean }) {
  const { colors } = useTheme()
  const [progress] = useState(() => new Animated.Value(0))
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined,
      disposed = false
    const update = (reduce: boolean) => {
      loop?.stop()
      progress.setValue(0)
      if (!reduce && !disposed) {
        loop = Animated.loop(
          Animated.timing(progress, { toValue: 1, duration: 1800, useNativeDriver: false }),
        )
        loop.start()
      }
    }
    AccessibilityInfo.isReduceMotionEnabled()
      .then(update)
      .catch(() => {})
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", update)
    return () => {
      disposed = true
      loop?.stop()
      listener.remove()
    }
  }, [progress])
  const size = small ? 30 : 54
  return (
    <View
      pointerEvents="none"
      testID="location-radar"
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
    >
      <Animated.View
        style={{
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size,
          borderWidth: 2,
          borderColor: colors.error,
          opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.85, 0] }),
          transform: [
            { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.4] }) },
          ],
        }}
      />
      <View
        style={{
          width: size * 0.65,
          height: size * 0.65,
          borderRadius: size,
          borderWidth: 1,
          borderColor: colors.error,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.error }} />
      </View>
    </View>
  )
}
type Pick = { kind: "product" | "equipment"; id: string }

function AreaChip({
  area,
  color,
  compact = false,
}: {
  area: string
  color: string
  compact?: boolean
}) {
  const { colors } = useTheme()
  return (
    <View
      style={{
        flexShrink: 1,
        borderRadius: 3,
        borderWidth: 1,
        borderColor: color,
        backgroundColor: colors.surfaceTertiary,
        paddingHorizontal: compact ? 5 : 8,
        paddingVertical: 3,
      }}
    >
      <Text
        numberOfLines={1}
        style={{ color: colors.onSurfaceSecondary, fontSize: compact ? 9 : 10, fontWeight: "600" }}
      >
        {formatText(area, "uppercase")}
      </Text>
    </View>
  )
}

function scrollRack(
  scroll: ScrollViewInstance | null,
  code: string | undefined,
  width: number,
  sections: Parameters<typeof rackOffset>[2],
) {
  if (code) scroll?.scrollTo({ x: rackOffset(code, width - 32, sections), animated: false })
}

export default function WarehouseMap() {
  const params = useLocalSearchParams<{
    product_id?: string
    equipment_id?: string
    wh?: string
    bin_id?: string
    view?: string
  }>()
  const { user } = useAuth()
  return (
    <WarehouseMapContent
      key={JSON.stringify([
        params.product_id,
        params.equipment_id,
        params.wh,
        params.bin_id,
        params.view,
        user?.warehouse_id,
      ])}
    />
  )
}

function WarehouseMapContent() {
  const params = useLocalSearchParams<{
    product_id?: string
    equipment_id?: string
    wh?: string
    bin_id?: string
    view?: string
  }>()
  const { user, ready } = useAuth()
  const router = useRouter()
  const { colors } = useTheme()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const desktop = width >= 1050
  const [storageMode, setStorageMode] = useState(false)
  const [wh, setWh] = useState(params.wh || user?.warehouse_id || "QLD")
  const [search, setSearch] = useState("")
  const [debounced, setDebounced] = useState("")
  const [pick, setPick] = useState<Pick | null>(
    params.equipment_id
      ? { kind: "equipment", id: params.equipment_id }
      : params.product_id
        ? { kind: "product", id: params.product_id }
        : null,
  )
  const [chosen, setChosen] = useState(params.bin_id)
  const [view, setView] = useState(locatorView(params.view))
  const [locationOpen, setLocationOpen] = useState(false)
  const [locationSearch, setLocationSearch] = useState("")
  const [sectionCode, setSectionCode] = useState("SEC1")
  const rackScroll = useRef<ScrollViewInstance>(null)
  const pageScroll = useRef<ScrollViewInstance>(null)
  const rackPosition = useRef({ column: 0, rack: 0 })
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])
  const active = ready && !!user
  const layout = useApi<WarehouseLayout>(active ? `/warehouse-layout/${wh}` : null)
  const sections = useMemo(() => layoutSections(layout.data), [layout.data])
  const locate = (code?: string | null) => locateBin(code, sections)
  const products = useApi<any[]>(
    active
      ? `/products?warehouse_id=${encodeURIComponent(wh)}&q=${encodeURIComponent(debounced)}`
      : null,
  )
  const equipment = useApi<any[]>(
    active ? `/equipment?warehouse_id=${encodeURIComponent(wh)}` : null,
  )
  const bins = useApi<any[]>(active ? `/bins?warehouse_id=${encodeURIComponent(wh)}` : null)
  const detail = useApi<any>(
    active && pick
      ? `/${pick.kind === "product" ? "products" : "equipment"}/${encodeURIComponent(pick.id)}`
      : null,
  )
  const item = detail.data
  const home = bins.data?.find((b) => b.id === item?.home_bin_id)
  const locations: any[] =
    pick?.kind === "equipment"
      ? item?.warehouse_id === wh && home
        ? [{ bin_id: home.id, bin_code: home.code, qty: 1 }]
        : []
      : (item?.locations || []).filter((l: any) => l.warehouse_id === wh)
  const selectedBin = !pick && chosen ? bins.data?.find((b) => b.id === chosen) : null
  const selected =
    locations.find((l) => l.bin_id === chosen) ||
    locations[0] ||
    (selectedBin ? { bin_id: selectedBin.id, bin_code: selectedBin.code } : undefined)
  const target = locate(selected?.bin_code)
  const activeView = target ? sectionView(target.section) : view
  const visibleSections = sections.filter((s) => sectionView(s) === activeView)
  const section =
    target?.section || visibleSections.find((s) => s.code === sectionCode) || visibleSections[0]
  const away =
    pick?.kind === "equipment" &&
    (item?.status === "checked_out" || item?.registry_status === "In transit")
  const phrase = debounced.toLowerCase()
  const results = [
    ...(products.data || []).map((p) => ({ kind: "product" as const, item: p, code: p.sku })),
    ...(equipment.data || [])
      .filter((e) => `${e.code} ${e.name} ${e.category}`.toLowerCase().includes(phrase))
      .map((e) => ({ kind: "equipment" as const, item: e, code: e.code })),
  ]
  if (!debounced) results.sort((a, b) => Number(!!b.item.map_demo) - Number(!!a.item.map_demo))
  const mapWidth = desktop ? Math.min(width - 440, 1100) : Math.max(1, width - 74)
  const canvasWidth = activeView === "yard" ? Math.max(mapWidth, 1000) : mapWidth
  const scale = canvasWidth / 1060
  const choose = (p: Pick) => {
    setPick(p)
    setChosen(undefined)
  }
  const targetCode = target?.code
  const scrollToTarget = () => scrollRack(rackScroll.current, targetCode, mapWidth, sections)
  const focusRack = () => {
    scrollRack(rackScroll.current, targetCode, mapWidth, sections)
    pageScroll.current?.scrollTo({
      y: Math.max(0, rackPosition.current.column + rackPosition.current.rack + 12),
      animated: true,
    })
  }
  useEffect(() => {
    scrollRack(rackScroll.current, targetCode, mapWidth, sections)
  }, [targetCode, mapWidth, sections])
  if (!ready) return <Loading />
  if (!user) return <Redirect href={PATH.LOGIN} />
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="warehouse-map-screen">
      <Header title="Warehouse locator" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ref={pageScroll}
        testID="warehouse-locator-scroll"
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: insets.bottom + 40 }}
      >
        <View
          style={{ flexDirection: desktop ? "row" : "column", gap: 20, alignItems: "flex-start" }}
        >
          <View style={{ width: desktop ? 340 : "100%", gap: 14 }}>
            {user?.role === "admin" && (
              <Button
                testID="locator-add-bin-location"
                title="Add bin location"
                icon="plus"
                onPress={() => router.push({ pathname: PATH.BIN, params: { wh, create: "1" } })}
              />
            )}
            {user?.role === "admin" && (
              <Button
                title="Edit warehouse layout"
                variant="secondary"
                onPress={() =>
                  router.push({ pathname: PATH.WAREHOUSE_LAYOUT, params: { wh, view: activeView } })
                }
              />
            )}
            {!!layout.data?.title && <Body>{layout.data.title}</Body>}
            {layout.isError && (
              <ErrorState message={layout.error.message} onRetry={layout.refetch} />
            )}
            {!layout.data?.configured && (
              <Body>
                Reference layout — confirm or edit this warehouse plan before setting up its bins.
              </Body>
            )}
            <ChipRow
              testIDPrefix="map-warehouse"
              options={(isRegionalManager(user)
                ? [user.warehouse_id || "QLD"]
                : warehouseIds
              ).map((value) => ({ label: warehouseLabel(value), value }))}
              value={wh}
              onChange={(value) => {
                setWh(value)
                setPick(null)
                setChosen(undefined)
              }}
            />
            <Field
              testID="map-search"
              label="Find stock or equipment"
              placeholder="Name, SKU or equipment code"
              value={search}
              onChangeText={setSearch}
              autoCapitalize="none"
            />
            <Label>{debounced ? "Search results" : "Stock and equipment"}</Label>
            {(products.isLoading || equipment.isLoading) && <Loading />}
            {products.isError && (
              <ErrorState message={(products.error as Error).message} onRetry={products.refetch} />
            )}
            {equipment.isError && (
              <ErrorState
                message={(equipment.error as Error).message}
                onRetry={equipment.refetch}
              />
            )}
            <ScrollView style={{ maxHeight: desktop ? 620 : 260 }} nestedScrollEnabled>
              <View style={{ gap: 8 }}>
                {results.slice(0, 40).map((result) => {
                  const eHome = bins.data?.find((b) => b.id === result.item.home_bin_id)
                  const location =
                    result.kind === "product"
                      ? result.item.locations
                          ?.map((l: any) => l.bin_code)
                          .filter(Boolean)
                          .join(" · ")
                      : eHome?.code || result.item.storage_location_text
                  const highlighted = pick?.id === result.item.id && pick?.kind === result.kind
                  return (
                    <Card
                      key={`${result.kind}-${result.item.id}`}
                      testID={`map-result-${result.code}`}
                      onPress={() => choose({ kind: result.kind, id: result.item.id })}
                      style={{
                        borderColor: highlighted ? colors.brandPrimary : colors.border,
                        gap: 5,
                      }}
                    >
                      <Label>
                        {result.kind === "product" ? "Stock" : "Equipment"}
                        {result.item.map_demo ? " · Test item" : ""}
                      </Label>
                      <Body style={{ color: colors.onSurface, fontWeight: "800" }}>
                        {result.item.name}
                      </Body>
                      <Mono>{result.code}</Mono>
                      <Body style={{ fontSize: 12 }}>
                        {location || "Storage location not assigned"}
                      </Body>
                      {result.kind === "equipment" && (
                        <Body style={{ fontSize: 12 }}>
                          {result.item.status.replaceAll("_", " ")}
                          {result.item.status !== "available" ? " · home storage only" : ""}
                        </Body>
                      )}
                    </Card>
                  )
                })}
                {!products.isLoading && !equipment.isLoading && !results.length && (
                  <Body>No matching stock or equipment. Try another name or code.</Body>
                )}
                {results.length > 40 && (
                  <Body>Showing 40 matches. Refine your search to find an item.</Body>
                )}
              </View>
            </ScrollView>
          </View>
          <View
            onLayout={(event) => {
              rackPosition.current.column = event.nativeEvent.layout.y
            }}
            style={{
              flex: desktop ? 1 : undefined,
              width: desktop ? undefined : "100%",
              gap: 16,
              minWidth: 0,
            }}
          >
            <Card style={{ gap: 10, borderColor: target ? colors.brandPrimary : colors.border }}>
              {detail.isLoading ? (
                <Loading />
              ) : detail.isError ? (
                <ErrorState message={(detail.error as Error).message} onRetry={detail.refetch} />
              ) : item ? (
                <>
                  <Label>
                    {away ? "Home storage · equipment currently away" : "Item location"}
                    {item.map_demo ? " · Test item" : ""}
                  </Label>
                  <H3>{item.name}</H3>
                  {locations.length > 1 && (
                    <ChipRow
                      testIDPrefix="map-location"
                      options={locations.map((l) => ({
                        value: l.bin_id,
                        label: `${l.bin_code} · ${l.qty}`,
                      }))}
                      value={selected?.bin_id}
                      onChange={setChosen}
                    />
                  )}
                  <Mono testID="map-location-code">
                    {selected?.bin_code || item.storage_location_text || "No storage bin assigned"}
                  </Mono>
                  {target ? (
                    <Body testID="map-location-description">
                      {target.section.area} → {target.section.name || target.section.code} →{" "}
                      {target.section.kind === "yard"
                        ? `Position ${String(target.bay).padStart(2, "0")}`
                        : `Level ${target.level} · Bay ${String(target.bay).padStart(2, "0")}`}
                      {pick?.kind === "product" ? ` · ${selected.qty} ${item.unit} on hand` : ""}
                    </Body>
                  ) : (
                    <Body>
                      This location is not mapped. Existing stock locations have been preserved.
                    </Body>
                  )}
                  {target && (
                    <Button
                      testID="map-focus-bin"
                      title="Show exact bin"
                      variant="primary"
                      icon="radar"
                      onPress={focusRack}
                    />
                  )}
                  {away && (
                    <Body>
                      Equipment is {item.status.replaceAll("_", " ")}. The marker shows its assigned
                      home bin, not its current physical position.
                    </Body>
                  )}
                  <Button
                    title={pick?.kind === "equipment" ? "Equipment details" : "Product details"}
                    variant="secondary"
                    icon="information-outline"
                    onPress={() =>
                      router.push({
                        pathname: pick?.kind === "equipment" ? "/equipment/[id]" : "/product/[id]",
                        params: { id: item.id, wh },
                      })
                    }
                  />
                  {selected && (
                    <Button
                      title="View bin contents"
                      variant="ghost"
                      icon="package-variant"
                      onPress={() =>
                        router.push({
                          pathname: PATH.BIN_DETAIL,
                          params: { id: selected.bin_id, view: "1" },
                        })
                      }
                    />
                  )}
                </>
              ) : (
                <>
                  <H3>Where is it stored?</H3>
                  <Body>
                    Choose a search result to light up its rack, storeroom, container or yard
                    location. You can also explore the sections below.
                  </Body>
                </>
              )}
              {bins.isError && (
                <ErrorState message={(bins.error as Error).message} onRetry={bins.refetch} />
              )}
            </Card>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="radar" size={22} color={colors.brandPrimary} />
              <Label>{locatorViews.find((option) => option.value === activeView)?.label}</Label>
            </View>
            <ChipRow
              testIDPrefix="map-view"
              value={activeView}
              options={locatorViews}
              onChange={(value) => {
                setView(locatorView(value))
                router.setParams({
                  view: value,
                  product_id: undefined,
                  equipment_id: undefined,
                  bin_id: undefined,
                })
                setPick(null)
                setChosen(undefined)
                setLocationOpen(false)
              }}
            />
            <View style={{ gap: 8 }}>
              <Pressable
                testID="map-location-selector"
                accessibilityRole="button"
                accessibilityLabel="Choose a location"
                accessibilityState={{ expanded: locationOpen }}
                onPress={() => setLocationOpen(!locationOpen)}
                style={{
                  padding: 14,
                  borderWidth: 1,
                  borderColor: colors.borderStrong,
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <Body>
                  {section
                    ? `${section.code}${section.name && section.name !== section.code ? ` · ${section.name}` : ""}`
                    : "No locations in this view"}
                </Body>
                <Icon
                  name={locationOpen ? "chevron-up" : "chevron-down"}
                  size={20}
                  color={colors.onSurface}
                />
              </Pressable>
              {locationOpen && (
                <Card style={{ gap: 8 }}>
                  <Field
                    label="Find location"
                    placeholder="Container ID or section name"
                    value={locationSearch}
                    onChangeText={setLocationSearch}
                  />
                  <ScrollView nestedScrollEnabled style={{ maxHeight: 220 }}>
                    {visibleSections
                      .filter((s) =>
                        `${s.code} ${s.name || ""}`
                          .toLowerCase()
                          .includes(locationSearch.toLowerCase()),
                      )
                      .map((s) => (
                        <Pressable
                          key={s.code}
                          accessibilityRole="button"
                          onPress={() => {
                            setPick(null)
                            setChosen(undefined)
                            setSectionCode(s.code)
                            setLocationOpen(false)
                          }}
                          style={{
                            padding: 12,
                            borderBottomWidth: 1,
                            borderColor: colors.border,
                            backgroundColor:
                              section?.code === s.code ? colors.surfaceTertiary : colors.surface,
                          }}
                        >
                          <Body>
                            {s.code}
                            {s.name && s.name !== s.code ? ` · ${s.name}` : ""}
                          </Body>
                        </Pressable>
                      ))}
                  </ScrollView>
                </Card>
              )}
            </View>
            <Body style={{ fontSize: 12 }}>
              Schematic plan · Use Edit warehouse layout to reposition or resize containers and yard
              areas.
            </Body>
            <Body style={{ fontSize: 12 }}>
              Filled bins are highlighted · Empty bins are faded · Unregistered positions are
              neutral · Radar shows your selected location.
            </Body>
            {target && (
              <Body style={{ fontSize: 12 }}>
                Tap the radar area to jump to {target.code} in the detailed location view.
              </Body>
            )}
            {activeView === "yard" && (
              <Body style={{ fontSize: 12 }}>
                Containers follow the photo from left to right. Swipe across the yard plan on
                smaller screens.
              </Body>
            )}
            {!visibleSections.length && (
              <Body>No locations configured here yet. Add them in Edit warehouse layout.</Body>
            )}
            <ScrollView horizontal showsHorizontalScrollIndicator={activeView === "yard"}>
              <View
                testID="warehouse-map-canvas"
                style={{
                  width: canvasWidth,
                  height: 735 * scale,
                  backgroundColor: colors.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: colors.borderStrong,
                  borderRadius: 8,
                }}
              >
                {[...visibleSections]
                  .sort((a, b) => Number(b.code === "YARD") - Number(a.code === "YARD"))
                  .map((s) => {
                    const selectedSection = section?.code === s.code,
                      hit = target?.section.code === s.code
                    const surroundingYard =
                      activeView === "yard" && s.kind === "yard" && s.code === "YARD"
                    const container = s.kind === "container"
                    return (
                      <Pressable
                        key={s.code}
                        testID={`map-section-${s.code}`}
                        accessibilityRole="button"
                        accessibilityLabel={
                          hit
                            ? `Show exact bin ${target?.code} in ${s.area}`
                            : `Explore ${s.code}, ${s.area} area`
                        }
                        onPress={() => {
                          if (hit) {
                            focusRack()
                            return
                          }
                          setPick(null)
                          setChosen(undefined)
                          setSectionCode(s.code)
                        }}
                        style={{
                          position: "absolute",
                          left: surroundingYard ? 12 : s.x * scale,
                          top: surroundingYard ? 12 : s.y * scale,
                          width: surroundingYard ? canvasWidth - 24 : s.width * scale,
                          height: surroundingYard ? 735 * scale - 24 : s.height * scale,
                          zIndex: surroundingYard ? 0 : 1,
                          borderWidth: selectedSection ? 2 : 1,
                          borderColor: s.color,
                          backgroundColor: selectedSection
                            ? colors.surfaceTertiary
                            : colors.surface,
                          padding: container ? 3 : 8 * scale,
                          gap: 7 * scale,
                        }}
                      >
                        {surroundingYard ? (
                          <View
                            style={{
                              flexDirection: "row",
                              gap: 12,
                              alignItems: "center",
                              padding: 12,
                            }}
                          >
                            <Icon name="map-marker-outline" size={24} color={colors.onSurface} />
                            <Text
                              style={{ fontSize: 18, fontWeight: "800", color: colors.onSurface }}
                            >
                              {s.name || "Yard"}
                            </Text>
                            {hit && <Radar small />}
                          </View>
                        ) : (
                          <>
                            {container && (
                              <View
                                pointerEvents="none"
                                testID={`container-label-${s.code}`}
                                style={{
                                  position: "absolute",
                                  left: 3,
                                  right: 3,
                                  top: 8,
                                  zIndex: 3,
                                  alignItems: "center",
                                }}
                              >
                                <Text
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  minimumFontScale={0.75}
                                  style={{
                                    width: "100%",
                                    color: colors.onSurface,
                                    fontSize: 10,
                                    fontWeight: "800",
                                    textAlign: "center",
                                  }}
                                >
                                  {s.code}
                                </Text>
                              </View>
                            )}
                            {!container && (
                              <View
                                testID={`map-area-${s.code}`}
                                style={{
                                  flexDirection: s.width * scale < 120 ? "column" : "row",
                                  alignItems: "flex-start",
                                  gap: 3,
                                  overflow: "hidden",
                                }}
                              >
                                <Text
                                  style={{
                                    color: s.color,
                                    fontWeight: "800",
                                    fontSize: Math.max(8, 16 * scale),
                                  }}
                                >
                                  {s.kind === "storeroom"
                                    ? s.name || s.code
                                    : s.kind && s.kind !== "rack"
                                      ? s.code
                                      : s.name || s.code}
                                </Text>
                                {s.width * scale >= 120 && (
                                  <AreaChip area={s.area} color={s.color} compact />
                                )}
                              </View>
                            )}
                            <View
                              style={{
                                flex: 1,
                                flexDirection: s.orientation === "vertical" ? "column" : "row",
                                gap: 3 * scale,
                              }}
                            >
                              {Array.from({ length: s.bays }, (_, index) => {
                                const marked = hit && target?.bay === index + 1
                                const bayBins = bins.data?.filter(
                                  (b) =>
                                    locate(b.code)?.section.code === s.code &&
                                    locate(b.code)?.bay === index + 1,
                                )
                                const emphasis = binEmphasis(
                                  bayBins?.length
                                    ? {
                                        content_count: bayBins.reduce(
                                          (sum, b) => sum + (b.content_count ?? b.sku_count ?? 0),
                                          0,
                                        ),
                                      }
                                    : undefined,
                                  Boolean(marked),
                                )
                                return (
                                  <View
                                    key={index}
                                    testID={`map-bay-${s.code}-${index + 1}`}
                                    style={{
                                      flex: 1,
                                      opacity: emphasis.opacity,
                                      borderWidth: marked ? 2 : 1,
                                      borderColor: marked
                                        ? colors.error
                                        : emphasis.occupied
                                          ? s.color
                                          : colors.borderStrong,
                                      backgroundColor:
                                        marked || emphasis.occupied
                                          ? colors.brandTertiary
                                          : colors.surfaceSecondary,
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    {marked && (
                                      <View style={{ position: "absolute", zIndex: 2 }}>
                                        <Radar small />
                                      </View>
                                    )}
                                    <Text
                                      style={{
                                        color: colors.onSurface,
                                        fontSize: Math.max(6, 10 * scale),
                                      }}
                                    >
                                      {index + 1}
                                    </Text>
                                  </View>
                                )
                              })}
                            </View>
                          </>
                        )}
                      </Pressable>
                    )
                  })}
              </View>
            </ScrollView>
            {section && (
              <View
                testID="warehouse-rack-destination"
                onLayout={(event) => {
                  rackPosition.current.rack = event.nativeEvent.layout.y
                }}
              >
                <Card style={{ gap: 12 }}>
                  <View
                    style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}
                  >
                    <Label>{section.name || section.code}</Label>
                    <AreaChip area={section.area} color={section.color} />
                    <Label style={{ fontSize: 10 }}>
                      {section.aisle ||
                        (section.kind && section.kind !== "rack"
                          ? "Storage access"
                          : "Rack access")}
                    </Label>
                  </View>
                  <Body>
                    {section.kind === "yard"
                      ? "Yard storage positions"
                      : section.kind === "container"
                        ? `Container storage${section.size ? ` · ${section.size}` : ""}`
                        : section.kind === "storeroom"
                          ? "Storeroom storage"
                          : "Rack elevation · Level 1 is the bottom"}
                    {target ? ` · Target: ${target.code}` : ""}
                  </Body>
                  {isStaff(user) && (
                    <Button
                      title={storageMode ? "Show bin contents" : "Manage pallet / storage"}
                      variant="secondary"
                      onPress={() => setStorageMode(!storageMode)}
                    />
                  )}
                  {storageMode ? (
                    <StorageWorkspace
                      key={`${wh}-${section.code}`}
                      warehouse={wh}
                      section={section}
                    />
                  ) : (
                    <ScrollView
                      horizontal
                      ref={rackScroll}
                      testID="warehouse-rack-view"
                      onContentSizeChange={scrollToTarget}
                    >
                      <View
                        style={{ width: detailWidth(section), height: section.levels * 140 + 24 }}
                      >
                        {section.code === "SEC4" && section.first_bay_per_level?.[0] === 5 && (
                          <View
                            pointerEvents="none"
                            style={{
                              position: "absolute",
                              left: 73,
                              top: (section.levels - 2) * 140 + 12,
                              width: 4 * 64 - 8,
                              height: 2 * 140 - 28,
                              backgroundColor: colors.surfaceSecondary,
                              borderWidth: 1,
                              borderColor: colors.border,
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <Body>SEC3 / access</Body>
                            <Body style={{ fontSize: 11 }}>No SEC4 bins here</Body>
                          </View>
                        )}
                        {Array.from(
                          { length: section.levels },
                          (_, index) => section.levels - index,
                        ).map((level) => (
                          <View key={level}>
                            <Text
                              style={{
                                position: "absolute",
                                top: (section.levels - level) * 140 + 58,
                                left: 0,
                                color: colors.onSurface,
                                width: 65,
                                fontWeight: "800",
                              }}
                            >
                              {section.kind === "yard" ? "YARD" : `LEVEL ${level}`}
                            </Text>
                            {bayNumbers(section, level).map((bay) => {
                              const code = binCode(section, level, bay)
                              const hit = target?.code === code
                              const bin = bins.data?.find((b) => locate(b.code)?.code === code)
                              const emphasis = binEmphasis(bin, hit)
                              const span = baySpan(section, level, bay)
                              return (
                                <Pressable
                                  key={code}
                                  testID={`rack-bin-${code}`}
                                  accessibilityRole="button"
                                  disabled={!bin}
                                  accessibilityLabel={`${code}, ${!bin ? "unregistered position" : emphasis.occupied ? "contains items" : "empty"}${span > 1 ? `, spans ${span} levels` : ""}${hit ? ", selected location" : ""}`}
                                  onPress={() =>
                                    bin &&
                                    router.push({
                                      pathname: PATH.BIN_DETAIL,
                                      params: { id: bin.id, view: "1" },
                                    })
                                  }
                                  style={{
                                    position: "absolute",
                                    left: bayLeft(section, level, bay),
                                    top: (section.levels - level - span + 1) * 140 + 12,
                                    width: 60,
                                    height: span * 140 - 28,
                                    opacity: emphasis.opacity,
                                    borderWidth: hit || emphasis.occupied ? 2 : 1,
                                    borderColor: hit ? colors.error : section.color,
                                    backgroundColor:
                                      hit || emphasis.occupied
                                        ? colors.brandTertiary
                                        : colors.surfaceTertiary,
                                    alignItems: "center",
                                    justifyContent: "center",
                                    borderRadius: 4,
                                  }}
                                >
                                  {hit ? (
                                    <Radar />
                                  ) : (
                                    <Icon
                                      name={
                                        emphasis.occupied
                                          ? "package-variant-closed"
                                          : "package-variant"
                                      }
                                      size={20}
                                      color={emphasis.occupied ? colors.brandPrimary : colors.muted}
                                    />
                                  )}
                                  <Text
                                    style={{
                                      color: colors.onSurface,
                                      fontSize: 11,
                                      fontWeight: hit ? "800" : "500",
                                    }}
                                  >
                                    {section.kind === "yard"
                                      ? `P${String(bay).padStart(2, "0")}`
                                      : section.kind !== "rack" &&
                                          section.bays === 1 &&
                                          section.levels === 1
                                        ? section.code
                                        : `L${level} · B${String(bay).padStart(2, "0")}`}
                                  </Text>
                                  {span > 1 && (
                                    <Text style={{ color: colors.onSurface, fontSize: 9 }}>
                                      Tall bay
                                    </Text>
                                  )}
                                  {emphasis.occupied && (
                                    <Text style={{ color: colors.onSurface, fontSize: 9 }}>
                                      {bin?.content_count ?? bin?.sku_count} contents
                                    </Text>
                                  )}
                                </Pressable>
                              )
                            })}
                          </View>
                        ))}
                      </View>
                    </ScrollView>
                  )}
                  {!!section.first_bay_per_level?.length && (
                    <Body>
                      Starting bay per level (bottom to top):{" "}
                      {section.first_bay_per_level.join(" / ")}. Gaps are intentionally not storage
                      bins.
                    </Body>
                  )}
                  <Body>
                    Positions per level (bottom to top):{" "}
                    {section.bays_per_level?.join(" / ") || `${section.bays} each`}. Layout revision{" "}
                    {layout.data?.revision || 0}.
                  </Body>
                </Card>
              </View>
            )}
            <Body style={{ fontSize: 12 }}>
              Confirm warehouse assignment and bay-number direction on site. Radar indicates a
              recorded storage location, not live indoor tracking. Occupancy reflects recorded
              stock, stored equipment and rig pallets.
            </Body>
          </View>
        </View>
      </ScrollView>
    </View>
  )
}
