import { warehouseIds, warehouseLabel } from "config/warehouse"
import { Pressable, View } from "react-native"
import { isRegionalManager } from "state/auth"
import { PATH } from "route/path"
import { Body, Button, ChipRow, ErrorState, Field, Label, Loading } from "component/ui"
import { useTheme } from "design/theme"
import type { ProductForm } from "feature/product/hook/use-product-form"

export function StockLocation({
  model,
}: {
  model: Pick<
    ProductForm,
    | "user"
    | "router"
    | "warehouse"
    | "bins"
    | "layout"
    | "settingUp"
    | "bin"
    | "search"
    | "suggestionsOpen"
    | "filtered"
    | "chooseWarehouse"
    | "searchLocation"
    | "chooseLocation"
    | "showSuggestions"
    | "setupLocations"
  >
}) {
  const { colors } = useTheme()
  const {
    user,
    router,
    warehouse,
    bins,
    layout,
    settingUp,
    bin,
    search,
    suggestionsOpen,
    filtered,
    setupLocations,
    chooseWarehouse,
    searchLocation,
    chooseLocation,
    showSuggestions,
  } = model
  return (
    <>
      {!isRegionalManager(user) && (
        <ChipRow
          testIDPrefix="stock-edit-warehouse"
          value={warehouse}
          onChange={chooseWarehouse}
          options={warehouseIds.map((value) => ({ value, label: warehouseLabel(value) }))}
        />
      )}
      <Field
        testID="stock-bin-search"
        label="Bin location"
        value={search}
        onFocus={showSuggestions}
        onChangeText={searchLocation}
        placeholder="Type SEC1, L1-B1, GPC07 or Yard"
        autoCapitalize="characters"
        autoCorrect={false}
      />
      {bins.isError ? (
        <ErrorState message={bins.error.message} onRetry={bins.refetch} />
      ) : bins.isLoading ? (
        <Loading />
      ) : (
        suggestionsOpen && (
          <View
            testID="stock-bin-suggestions"
            style={{ borderWidth: 1, borderColor: colors.border, flexShrink: 0 }}
          >
            <Label style={{ padding: 12 }}>
              {warehouse} · {filtered.length} matching locations
            </Label>
            {filtered.slice(0, 12).map((location) => (
              <Pressable
                key={location.id}
                testID={`stock-bin-suggestion-${location.code}`}
                accessibilityRole="button"
                accessibilityLabel={`Select ${location.code}`}
                onPress={() => chooseLocation(location)}
                style={{
                  minHeight: 48,
                  padding: 12,
                  gap: 4,
                  borderBottomWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surfaceSecondary,
                }}
              >
                <Body style={{ color: colors.onSurface, fontWeight: "700" }}>{location.code}</Body>
                {!!location.location_kind && (
                  <Label>
                    {location.location_kind === "container"
                      ? "Container"
                      : location.location_kind === "storeroom"
                        ? "Storeroom"
                        : location.location_kind === "yard"
                          ? "Yard"
                          : "Rack"}
                  </Label>
                )}
                {!!(location.name || location.location_name) && (
                  <Body style={{ fontSize: 12 }}>{location.name || location.location_name}</Body>
                )}
                {!location.on_map && (
                  <Body style={{ fontSize: 12 }}>Active location · outside the current map</Body>
                )}
              </Pressable>
            ))}
            {!filtered.length && (
              <Body style={{ padding: 12 }}>
                No matching active locations in {warehouse}. Check the warehouse, refresh locations
                or create the bin first.
              </Body>
            )}
          </View>
        )
      )}
      {user?.role === "admin" &&
        suggestionsOpen &&
        !bins.isLoading &&
        !bins.isError &&
        !filtered.length && (
          <Button
            testID="stock-add-bin-location"
            title="Add bin location"
            icon="plus"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: PATH.BIN,
                params: { wh: warehouse, create: "1", code: search.trim() },
              })
            }
          />
        )}
      {!!bin && (
        <Body>
          Selected location: {search} · {warehouse}
        </Body>
      )}
      {suggestionsOpen && filtered.length > 12 && (
        <Label>Showing 12 of {filtered.length} matches · keep typing to narrow the list</Label>
      )}
      {suggestionsOpen && !bins.isLoading && !bins.isError && !filtered.length && (
        <Body>
          {(bins.data || []).length} active bins loaded from the connected backend for {warehouse}.
          The map preview may show positions that have not been published as database bins.
        </Body>
      )}
      {user?.role === "admin" &&
        (!layout.data?.sections.some((section) => section.code === "STOREROOM-SHELF") ||
          !layout.data?.sections.some((section) => section.code === "STOREROOM-STOCK") ||
          !layout.data?.configured ||
          (!filtered.length && !!search.trim()) ||
          (warehouse === "QLD" &&
            (layout.data?.sections.some(
              (section) => section.code === "SEC4" && !section.first_bay_per_level?.length,
            ) ||
              !layout.data?.sections.some((section) => section.kind === "yard") ||
              layout.data?.container_presets?.some(
                (code) => !layout.data?.sections.some((section) => section.code === code),
              )))) && (
          <>
            <Body>
              {warehouse === "QLD"
                ? "Publish QLD racks, Yard, containers and Storeroom shelf/stock storage, including SEC4 revision 02. Custom container placement is kept. Existing bin IDs, quantities and history are preserved; removed positions remain outside the map."
                : "Publish missing bins from this warehouse's saved plan. Configure its own layout first."}
            </Body>
            {layout.isError && (
              <ErrorState message={layout.error.message} onRetry={layout.refetch} />
            )}
            <Button
              testID="stock-setup-locations"
              title={
                warehouse === "QLD" ? "Set up QLD warehouse locations" : "Set up warehouse bins"
              }
              variant="secondary"
              loading={settingUp}
              disabled={!layout.data || layout.isLoading}
              onPress={setupLocations}
            />
          </>
        )}
      <Button
        title="Refresh locations"
        variant="ghost"
        onPress={() => {
          void bins.refetch()
        }}
      />
      {user?.role === "admin" && (
        <Button
          title="Set up or edit warehouse bins"
          variant="secondary"
          onPress={() =>
            router.push({ pathname: PATH.WAREHOUSE_LAYOUT, params: { wh: warehouse } })
          }
        />
      )}
    </>
  )
}
