import { useMemo, useState }                              from "react"
import { FlatList, Pressable, View, useWindowDimensions } from "react-native"
import { useSafeAreaInsets }                              from "react-native-safe-area-context"
import { Redirect }                                       from "expo-router"
import { warehouseLabel, warehouseOptions }               from "config/warehouse"
import { PATH }                                           from "route/path"
import { isRegionalManager, isStaff, useAuth }            from "state/auth"
import {
  Body,
  Button,
  ChipRow,
  ErrorState,
  Field,
  Header,
  Icon,
  IconButton,
  Label,
  Loading,
  Row,
  useToast,
} from "component/ui"
import { printEnquiry }                                   from "feature/enquiry/print"
import { describe, reportHtml, rigNote, types, type Item }         from "feature/enquiry/report"
import { spacing, useTheme }                              from "design/theme"
import { useApi }                                         from "lib/hook"

const counts = [
  { label: "Available", key: "availableText" },
  { label: "Allocated", key: "allocatedText" },
  { label: "Total", key: "totalText" },
] as const

const categories = [
  { value: "", label: "All" },
  ...Object.entries(types).map(([value, label]) => ({ value, label })),
]

export default function InventoryEnquiry() {
  const { user }                  = useAuth()
  const { colors }                = useTheme()
  const desktop                   = useWindowDimensions().width >= 900
  const toast                     = useToast()
  const insets                    = useSafeAreaInsets()
  const [warehouse, setWarehouse] = useState("")
  const [kind, setKind]           = useState("")
  const [text, setText]           = useState("")
  const [includeRigs, setIncludeRigs] = useState(false)
  const [selected, setSelected]   = useState<string[]>([])
  const site                      = isRegionalManager(user) ? user.warehouse_id : warehouse
  const scope                     = site ? warehouseLabel(site) : "All warehouses"
  const path = `/inventory-enquiry?include_rigs=${includeRigs}${site ? "&warehouse_id=" + site : ""}`
  const q = useApi<{ rows: Item[]; generated_at: string; include_rigs: boolean }>(isStaff(user) ? path : null)
  const scopeMismatch = !!q.data && q.data.include_rigs !== includeRigs
  const records = useMemo(() => scopeMismatch ? [] : q.data?.rows.map(describe) || [], [q.data, scopeMismatch])
  const query                     = text.trim().toLowerCase()
  const rows                      = records.filter((row) => (!kind || row.kind === kind) && row.search.includes(query))
  const selectedIds               = useMemo(() => new Set(selected), [selected])
  const selectedRows              = useMemo(
    () => records.filter((row) => selectedIds.has(row.id)),
    [records, selectedIds]
  )
  const printRows = selected.length ? selectedRows : rows
  const date      = q.data
    ? new Date(q.data.generated_at).toLocaleString("en-AU", { timeZoneName: "short" })
    : ""
  if (!isStaff(user)) return <Redirect href={PATH.TAB_STOCK} />
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header
        title="Inventory"
        subtitle={scope}
        right={
          <IconButton icon="refresh" label="Refresh inventory" onPress={() => void q.refetch()} />
        }
      />
      <FlatList
        data={q.isError ? [] : rows}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxxl }}
        ListHeaderComponent={
          <View style={{ gap: spacing.md, paddingBottom: spacing.lg }}>
            <Field
              placeholder="Search name, code, serial, status or location"
              accessibilityLabel="Search inventory"
              value={text}
              onChangeText={setText}
            />
            <View style={{ flexDirection: desktop ? "row" : "column", gap: spacing.sm }}>
              <ChipRow
                inset={0}
                testIDPrefix="enquiry-kind"
                options={categories}
                value={kind}
                onChange={setKind}
              />
              {!isRegionalManager(user) && (
                <ChipRow
                  inset={0}
                  testIDPrefix="enquiry-site"
                  options={[{ value: "", label: "All warehouses" }, ...warehouseOptions]}
                  value={warehouse}
                  onChange={(value) => {
                    setWarehouse(value)
                    setSelected([])
                  }}
                />
              )}
            </View>
            <Pressable
              testID="include-rigs"
              accessibilityRole="checkbox"
              accessibilityState={{ checked: includeRigs }}
              onPress={() => setIncludeRigs((value) => !value)}
              style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44 }}
            >
              <Icon name={includeRigs ? "checkbox-marked" : "checkbox-blank-outline"} size={22} color={colors.brandPrimary} />
              <Body>Include rig holdings</Body>
            </Pressable>
            {includeRigs && <Body>{rigNote}</Body>}
            {!q.isFetching && !q.isError && !scopeMismatch && selected.length > selectedRows.length && (
              <Body>{selected.length - selectedRows.length} selected outside this view will be excluded from print.</Body>
            )}
            <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <Label>
                {rows.length} results · {q.isFetching ? "Refreshing…" : date}
              </Label>
              {!!selected.length && (
                <Button title="Clear selection" variant="ghost" onPress={() => setSelected([])} />
              )}
            </Row>
            {desktop && (
              <Row style={{ paddingHorizontal: spacing.md, gap: spacing.md }}>
                <View style={{ width: 22 }} />
                <Label style={{ flex: 3 }}>Item / code / serial</Label>
                <Label style={{ flex: 1.6 }}>Type</Label>
                <Label style={{ flex: 4 }}>Location / holder</Label>
                <Row style={{ flex: 4, gap: spacing.sm }}>
                  {counts.map(({ label }) => <Label key={label} style={{ flex: 1 }}>{label}</Label>)}
                </Row>
                <Label style={{ flex: 2 }}>Status</Label>
              </Row>
            )}
          </View>
        }
        ListEmptyComponent={
          q.isLoading ? (
            <Loading />
          ) : q.isError ? (
            <ErrorState message={q.error.message} onRetry={q.refetch} />
          ) : (
            <Body>{scopeMismatch ? "The inventory service needs updating. Refresh after the update." : "No matching inventory."}</Body>
          )
        }
        renderItem={({ item }) => {
          const checked = selectedIds.has(item.id)
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              onPress={() =>
                setSelected((ids) =>
                  checked ? ids.filter((id) => id !== item.id) : [...ids, item.id]
                )
              }
              style={{
                flexDirection: "row",
                gap: spacing.md,
                padding: spacing.md,
                borderBottomWidth: 1,
                borderColor: colors.divider,
                backgroundColor: checked ? colors.selection : colors.surfaceSecondary,
              }}
            >
              <Icon
                name={checked ? "checkbox-marked" : "checkbox-blank-outline"}
                color={checked ? colors.brandPrimary : colors.muted}
                size={22}
              />
              <View style={{ flex: 1, flexDirection: desktop ? "row" : "column", gap: spacing.md }}>
                <View style={desktop && { flex: 3 }}>
                  <Body style={{ fontWeight: "800" }}>{item.name}</Body>
                  <Label>{item.identity}</Label>
                </View>
                <Body style={desktop ? { flex: 1.6 } : {}}>{types[item.kind]}</Body>
                <View style={desktop && { flex: 4 }}>
                  <Body>{item.places.join("\n")}</Body>
                </View>
                <Row style={{ ...(desktop && { flex: 4 }), gap: spacing.sm }}>
                  {counts.map(({ label, key }) => (
                    <View key={key} style={{ flex: 1 }}>
                      {!desktop && <Label style={{ fontSize: 10 }}>{label}</Label>}
                      <Body style={{ fontWeight: "700" }}>{item[key]}</Body>
                    </View>
                  ))}
                </Row>
                <Body style={{ ...(desktop && { flex: 2 }), fontWeight: "700" }}>{item.status}</Body>
              </View>
            </Pressable>
          )
        }}
      />
      <View style={{ padding: spacing.lg, paddingBottom: spacing.lg + insets.bottom }}>
        <Button
          icon="printer"
          title={`Print ${selected.length ? "selected" : "results"} (${printRows.length})`}
          disabled={!printRows.length || q.isFetching || q.isError}
          onPress={() =>
            printEnquiry(reportHtml(printRows, scope, date, includeRigs)).catch((error) =>
              toast(error.message, "error")
            )
          }
        />
      </View>
    </View>
  )
}
