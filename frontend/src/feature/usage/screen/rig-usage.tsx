import type { Period, Report } from "feature/usage/model/type"
import { NetBar } from "feature/usage/component/net-bar"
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
const number = (value: number) =>
  value.toLocaleString(undefined, { maximumFractionDigits: 2 })

export function RigUsageScreen() {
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
  const report = useApi<Report>(
    isStaff(user)
      ? `/reports/rig-usage?period=${period}&anchor=${anchor}${warehouse ? `&warehouse_id=${warehouse}` : ""}${product ? `&product_id=${encodeURIComponent(product)}` : ""}${rig ? `&rig_id=${encodeURIComponent(rig)}` : ""}`
      : null,
  )
  if (!user || !isStaff(user)) return <Redirect href={PATH.TAB} />
  const data = report.data
  const selected = data?.materials.find(
    (value) => value.product_id === data.selected_product_id,
  )
  const materialOptions = [
    ...new Map(
      (data?.materials || [])
        .filter((value) =>
          `${value.name} ${value.sku}`
            .toLowerCase()
            .includes(search.toLowerCase()),
        )
        .map((value) => [value.product_id, value]),
    ).values(),
  ]
  const detail = (data?.detail || []).filter((value) =>
    `${value.rig} ${value.name} ${value.sku}`
      .toLowerCase()
      .includes(detailSearch.toLowerCase()),
  )
  const rows = detail.slice((page - 1) * 30, page * 30)
  const rankingMax = Math.max(
    1,
    ...(data?.ranking || []).map((value) => Math.abs(value.net)),
  )
  const trendMax = Math.max(
    1,
    ...(data?.trend || []).flatMap((value) => [value.issued, value.returned]),
  )
  const reset = () => setPage(1)
  return (
    <View
      testID="rig-usage-screen"
      style={{ flex: 1, backgroundColor: colors.surface }}
    >
      <Header
        title="Rig material usage"
        subtitle="Issues, returns and rig comparisons"
      />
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
              <Field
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
              : ["", "QLD", "NSW"]
            ).map((value) => ({ value, label: value || "All warehouses" }))}
          />
          <Body>
            Net issued = issued − returned in the period. This measures material
            supplied, not confirmed site consumption. Quantities are never added
            across different products or units.
          </Body>
        </Card>
        {report.isLoading ? (
          <Loading />
        ) : report.isError ? (
          <ErrorState
            message={(report.error as Error).message}
            onRetry={report.refetch}
          />
        ) : (
          data && (
            <>
              <Label>
                {data.start} to {data.end_exclusive} (end exclusive) · Brisbane
                time
              </Label>
              <Row style={{ flexWrap: "wrap" }}>
                {[
                  ["Active rigs", data.summary.rig_count],
                  ["Materials", data.summary.material_count],
                  ["Issue / return lines", data.summary.movement_lines],
                ].map(([label, count]) => (
                  <Card
                    key={label}
                    style={{ flexGrow: 1, minWidth: 140, gap: spacing.sm }}
                  >
                    <Label>{label}</Label>
                    <H3>{count}</H3>
                  </Card>
                ))}
              </Row>
              {!!data.summary.unassigned_lines && (
                <Body>
                  {data.summary.unassigned_lines} material lines have no rig
                  assignment and are excluded from rig comparisons.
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
                      {selected
                        ? `${selected.name} · ${selected.sku}`
                        : "No material selected"}
                    </Body>
                    <Field
                      style={
                        desktop
                          ? { minHeight: 40, height: 40, fontSize: 14 }
                          : undefined
                      }
                      testID="usage-material-search"
                      label="Find a material in this period"
                      value={search}
                      onChangeText={setSearch}
                      placeholder="Product name or SKU"
                    />
                    <Row style={{ flexWrap: "wrap" }}>
                      {(search.trim() || !selected
                        ? materialOptions.slice(0, 6)
                        : []
                      ).map((value) => (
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
                      ))}
                    </Row>
                    {search.trim() && materialOptions.length > 6 && (
                      <Label>
                        Type to narrow {materialOptions.length} materials.
                      </Label>
                    )}
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: spacing.sm }}>
                    <Body>
                      {rig
                        ? `Rig: ${data.rigs.find((value) => value.id === rig)?.number || rig}`
                        : "Comparing all rigs. Type a rig number to narrow the report."}
                    </Body>
                    <Field
                      style={
                        desktop
                          ? { minHeight: 40, height: 40, fontSize: 14 }
                          : undefined
                      }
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
                          value.number
                            .toLowerCase()
                            .includes(rigSearch.toLowerCase()),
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
                </View>
              </Card>
              {data.mixed_units && (
                <Body>
                  This product has multiple recorded units. Use the detail
                  below; charts are withheld rather than adding unlike units.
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
                    <View
                      style={{
                        flexDirection: desktop ? "row" : "column",
                        gap: spacing.md,
                      }}
                    >
                      <Card style={{ flex: 1, minWidth: 0, gap: spacing.md }}>
                        <H3>Which rig has the highest net issue?</H3>
                        <Label>
                          {selected?.name} ·{" "}
                          {data.unit || "Select a single-unit material"}
                        </Label>
                        <Body>
                          Left of centre = net returns · right = net issued
                        </Body>
                        {data.ranking.slice(0, 10).map((value, index) => (
                          <View key={value.rig_id} style={{ gap: 6 }}>
                            <Row
                              style={{
                                justifyContent: "space-between",
                                flexWrap: "wrap",
                              }}
                            >
                              <Body>
                                {index + 1}. {value.rig}
                              </Body>
                              <Body>
                                {number(value.net)} {value.unit}
                              </Body>
                            </Row>
                            <NetBar value={value.net} maximum={rankingMax} />
                            <Label>
                              {number(value.issued)} issued ·{" "}
                              {number(value.returned)} returned
                            </Label>
                          </View>
                        ))}
                        {data.ranking.length > 10 && (
                          <Label>
                            Top 10 shown. All rigs appear in the detail below.
                          </Label>
                        )}
                      </Card>
                      <Card style={{ flex: 1, minWidth: 0, gap: spacing.md }}>
                        <H3>Issue and return trend</H3>
                        <Row style={{ flexWrap: "wrap" }}>
                          <Body style={{ color: colors.info }}>■ Issued</Body>
                          <Body style={{ color: colors.success }}>
                            ■ Returned
                          </Body>
                        </Row>
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator
                          contentContainerStyle={{
                            alignItems: "flex-end",
                            gap: 8,
                            minHeight: 210,
                          }}
                        >
                          {data.trend.map((value) => (
                            <View
                              key={value.period}
                              accessible
                              accessibilityLabel={`${value.period}: ${value.issued} issued, ${value.returned} returned, ${value.net} net ${data.unit || ""}`}
                              style={{ width: 44, gap: 8 }}
                            >
                              <View
                                style={{
                                  height: 130,
                                  flexDirection: "row",
                                  alignItems: "flex-end",
                                  justifyContent: "center",
                                  gap: 3,
                                }}
                              >
                                <View
                                  style={{
                                    width: 15,
                                    height: (value.issued / trendMax) * 130,
                                    backgroundColor: colors.info,
                                  }}
                                />
                                <View
                                  style={{
                                    width: 15,
                                    height: (value.returned / trendMax) * 130,
                                    backgroundColor: colors.success,
                                  }}
                                />
                              </View>
                              <Label>
                                {value.period.slice(period === "year" ? 5 : 8)}
                              </Label>
                              <Body style={{ fontSize: 11 }}>
                                {number(value.net)}
                              </Body>
                            </View>
                          ))}
                        </ScrollView>
                        <Body>
                          Scroll to view all{" "}
                          {period === "year" ? "months" : "days"}. Figures below
                          each date show net issued.
                        </Body>
                      </Card>
                    </View>
                  )}
                  <Card style={{ gap: spacing.md }}>
                    <H3>All rig / material detail</H3>
                    <Field
                      label="Filter detail"
                      value={detailSearch}
                      onChangeText={(value) => {
                        setDetailSearch(value)
                        reset()
                      }}
                      placeholder="Rig, material or SKU"
                    />
                    <Label>
                      Each line is a separate material and unit. Returns can
                      exceed issues within the selected period.
                    </Label>
                    <ScrollView
                      horizontal
                      contentContainerStyle={{ minWidth: "100%" }}
                    >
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
                          {["Issued", "Returned", "Net", "Unit"].map(
                            (label) => (
                              <Label key={label} style={{ width: 90 }}>
                                {label}
                              </Label>
                            ),
                          )}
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
                            {[
                              value.issued,
                              value.returned,
                              value.net,
                              value.unit,
                            ].map((entry, index) => (
                              <Body key={index} style={{ width: 90 }}>
                                {typeof entry === "number"
                                  ? number(entry)
                                  : entry}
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
                        onPress={() => setPage((value) => value - 1)}
                      />
                      <Body>
                        Page {page} · {detail.length} lines
                      </Body>
                      <Button
                        title="Next"
                        variant="secondary"
                        disabled={page * 30 >= detail.length}
                        onPress={() => setPage((value) => value + 1)}
                      />
                    </Row>
                  </Card>
                </>
              )}
              <Card style={{ gap: spacing.sm }}>
                <H3>Product pricing — later</H3>
                <Body>{data.pricing.message}</Body>
                <Body>
                  No currency values or cost rankings are inferred from material
                  quantities.
                </Body>
              </Card>
            </>
          )
        )}
      </ScrollView>
    </View>
  )
}
