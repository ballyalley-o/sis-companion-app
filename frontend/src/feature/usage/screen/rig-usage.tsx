import { warehouseIds, warehouseLabel } from "config/warehouse"
import { DateField } from "component/date-field"
import type { Period, Report } from "feature/usage/model/type"
import { UsageCharts } from "feature/usage/component/usage-charts"
import { UsageDetail } from "feature/usage/component/usage-detail"
import { useState } from "react"
import { ScrollView, View, useWindowDimensions } from "react-native"
import { Redirect } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import {
  Body,
  Button,
  Card,
  ChipRow,
  EmptyState,
  ErrorState,
  Field,
  H3,
  Header,
  Label,
  Loading,
  Row,
} from "component/ui"
import { TabStrip } from "component/tab-strip"
import { useApi } from "lib/hook"
import { isRegionalManager, isStaff, useAuth } from "state/auth"
import { PATH } from "route/path"
import { spacing, useTheme } from "design/theme"

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Brisbane",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
export function RigUsageScreen({
  rigId,
  embedded = false,
}: { rigId?: string; embedded?: boolean } = {}) {
  const { user } = useAuth()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const desktop = useWindowDimensions().width >= 1000
  const [period, setPeriod] = useState<Period>("month")
  const [date, setDate] = useState(today)
  const [anchor, setAnchor] = useState(date)
  const [warehouse, setWarehouse] = useState(
    isRegionalManager(user) ? user?.warehouse_id || "QLD" : "",
  )
  const [product, setProduct] = useState("")
  const [rig, setRig] = useState("")
  const [search, setSearch] = useState("")
  const [rigSearch, setRigSearch] = useState("")
  const [detailSearch, setDetailSearch] = useState("")
  const [page, setPage] = useState(1)
  const selectedRig = rigId || rig
  const report = useApi<Report>(
    isStaff(user)
      ? `/reports/rig-usage?period=${period}&anchor=${anchor}${warehouse ? `&warehouse_id=${warehouse}` : ""}${product ? `&product_id=${encodeURIComponent(product)}` : ""}${selectedRig ? `&rig_id=${encodeURIComponent(selectedRig)}` : ""}`
      : null,
  )
  if (!user || !isStaff(user)) return <Redirect href={PATH.TAB} />
  const data = report.data
  const selected = data?.materials.find((value) => value.product_id === data.selected_product_id)
  const materialOptions = [
    ...new Map(
      (data?.materials || [])
        .filter((value) =>
          `${value.name} ${value.sku}`.toLowerCase().includes(search.toLowerCase()),
        )
        .map((value) => [value.product_id, value]),
    ).values(),
  ]
  const detail = (data?.detail || []).filter((value) =>
    `${value.rig} ${value.name} ${value.sku}`.toLowerCase().includes(detailSearch.toLowerCase()),
  )
  const reset = () => setPage(1)
  return (
    <View testID="rig-usage-screen" style={{ flex: 1, backgroundColor: colors.surface }}>
      {!embedded && (
        <Header title="Rig material usage" subtitle="Issues, returns and rig comparisons" />
      )}
      <ScrollView
        contentContainerStyle={{
          padding: spacing.lg,
          paddingBottom: insets.bottom + spacing.xl,
          gap: spacing.md,
          maxWidth: 1500,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <TabStrip
          testIDPrefix="usage-period"
          value={period}
          onChange={(value) => {
            setPeriod(value)
            reset()
          }}
          options={[
            { value: "week", label: "Week" },
            { value: "month", label: "Month" },
            { value: "year", label: "Year" },
          ]}
        />
        <Card style={{ gap: spacing.md }}>
          <Row style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
            <View style={{ flexGrow: 1, minWidth: 180 }}>
              <DateField
                testID="usage-anchor"
                label="Date within reporting period (YYYY-MM-DD)"
                value={date}
                onChangeText={setDate}
                maxLength={10}
              />
            </View>
            <Button
              title="Apply date"
              variant="secondary"
              disabled={!/^\d{4}-\d{2}-\d{2}$/.test(date)}
              onPress={() => {
                setAnchor(date)
                reset()
              }}
            />
            <Button
              title="Refresh"
              variant="ghost"
              onPress={() => report.refetch()}
              disabled={report.isFetching}
            />
          </Row>
          {!rigId && (
            <ChipRow
              testIDPrefix="usage-warehouse"
              value={warehouse}
              onChange={(value) => {
                setWarehouse(value)
                setRig("")
                reset()
              }}
              options={(isRegionalManager(user)
                ? [user?.warehouse_id || "QLD"]
                : ["", ...warehouseIds]
              ).map((value) => ({ value, label: warehouseLabel(value) || "All warehouses" }))}
            />
          )}
          <Body>
            Net issued = issued − returned in the period. This measures material supplied, not
            confirmed site consumption. Quantities are never added across different products or
            units.
          </Body>
        </Card>
        {report.isLoading ? (
          <Loading />
        ) : report.isError ? (
          <ErrorState message={(report.error as Error).message} onRetry={report.refetch} />
        ) : (
          data && (
            <>
              <Label>
                {data.start} to {data.end_exclusive} (end exclusive) · Brisbane time
              </Label>
              <Row style={{ flexWrap: "wrap" }}>
                {[
                  ["Active rigs", data.summary.rig_count],
                  ["Materials", data.summary.material_count],
                  ["Issue / return lines", data.summary.movement_lines],
                ].map(([label, count]) => (
                  <Card key={label} style={{ flexGrow: 1, minWidth: 140, gap: spacing.sm }}>
                    <Label>{label}</Label>
                    <H3>{count}</H3>
                  </Card>
                ))}
              </Row>
              {!!data.summary.unassigned_lines && (
                <Body>
                  {data.summary.unassigned_lines} material lines have no rig assignment and are
                  excluded from rig comparisons.
                </Body>
              )}
              <Card style={{ gap: spacing.sm }}>
                <H3>Compare material</H3>
                <View
                  style={{
                    flexDirection: desktop ? "row" : "column",
                    gap: spacing.lg,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: spacing.sm }}>
                    <Body>
                      {selected ? `${selected.name} · ${selected.sku}` : "No material selected"}
                    </Body>
                    <Field
                      style={desktop ? { minHeight: 40, height: 40, fontSize: 14 } : undefined}
                      testID="usage-material-search"
                      label="Find a material in this period"
                      value={search}
                      onChangeText={setSearch}
                      placeholder="Product name or SKU"
                    />
                    <Row style={{ flexWrap: "wrap" }}>
                      {(search.trim() || !selected ? materialOptions.slice(0, 6) : []).map(
                        (value) => (
                          <Button
                            key={value.product_id}
                            title={`${value.name} · ${value.sku}`}
                            variant={
                              value.product_id === data.selected_product_id
                                ? "primary"
                                : "secondary"
                            }
                            onPress={() => {
                              setProduct(value.product_id)
                              setSearch("")
                              reset()
                            }}
                          />
                        ),
                      )}
                    </Row>
                    {search.trim() && materialOptions.length > 6 && (
                      <Label>Type to narrow {materialOptions.length} materials.</Label>
                    )}
                  </View>
                  {!rigId && (
                    <View style={{ flex: 1, minWidth: 0, gap: spacing.sm }}>
                      <Body>
                        {rig
                          ? `Rig: ${data.rigs.find((value) => value.id === rig)?.number || rig}`
                          : "Comparing all rigs. Type a rig number to narrow the report."}
                      </Body>
                      <Field
                        style={desktop ? { minHeight: 40, height: 40, fontSize: 14 } : undefined}
                        label="Find a rig in this period"
                        value={rigSearch}
                        onChangeText={setRigSearch}
                        placeholder="Rig number"
                      />
                      <Row style={{ flexWrap: "wrap" }}>
                        {rig && (
                          <Button
                            title="All rigs"
                            variant="secondary"
                            onPress={() => {
                              setRig("")
                              reset()
                            }}
                          />
                        )}
                        {(rigSearch.trim() ? data.rigs : [])
                          .filter((value) =>
                            value.number.toLowerCase().includes(rigSearch.toLowerCase()),
                          )
                          .slice(0, 8)
                          .map((value) => (
                            <Button
                              key={value.id}
                              title={value.number}
                              variant={rig === value.id ? "primary" : "secondary"}
                              onPress={() => {
                                setRig(value.id)
                                reset()
                              }}
                            />
                          ))}
                      </Row>
                    </View>
                  )}
                </View>
              </Card>
              {data.mixed_units && (
                <Body>
                  This product has multiple recorded units. Use the detail below; charts are
                  withheld rather than adding unlike units.
                </Body>
              )}
              {!data.materials.length ? (
                <EmptyState
                  title="No rig issues or returns in this period"
                  text="Try a different date or warehouse. Pending requests and un-dispatched orders are not included."
                />
              ) : (
                <>
                  {!data.mixed_units && !!data.unit && (
                    <UsageCharts
                      data={data}
                      selected={selected}
                      period={period}
                      desktop={desktop}
                    />
                  )}
                  <UsageDetail
                    detail={detail}
                    detailSearch={detailSearch}
                    onSearch={(value) => {
                      setDetailSearch(value)
                      reset()
                    }}
                    page={page}
                    onPage={setPage}
                  />
                </>
              )}
              <Card style={{ gap: spacing.sm }}>
                <H3>Product pricing — later</H3>
                <Body>{data.pricing.message}</Body>
                <Body>
                  No currency values or cost rankings are inferred from material quantities.
                </Body>
              </Card>
            </>
          )
        )}
      </ScrollView>
    </View>
  )
}
