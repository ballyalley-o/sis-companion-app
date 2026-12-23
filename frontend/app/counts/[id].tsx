import { VarianceSummary } from "feature/count/component/variance-summary"
import { SortHeader } from "component/table/sort-header"
import { sortRows, Sort } from "component/table/sort"
import { FeatureGate } from "component/feature-gate"
import { useState } from "react"
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import { useLocalSearchParams } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import {
  Body,
  Button,
  ErrorState,
  Field,
  Header,
  Label,
  Loading,
  Row,
  Sheet,
  StatusPill,
  useToast,
} from "component/ui"
import { spacing, useTheme } from "design/theme"
import {
  BinSelector,
  BinOption,
} from "feature/warehouse/component/bin-selector"
import { CountLine, CountRecord } from "feature/count/model/report"
import { CountItemDrawer } from "feature/count/component/item-drawer"
import { printCount } from "feature/count/service/print-count"

type Draft = { quantity: string; note: string }
const initial = (line: CountLine): Draft => ({
  quantity: line.counted === null ? "" : String(line.counted),
  note: line.note || "",
})
const changed = (line: CountLine, draft: Draft) =>
  draft.quantity !== initial(line).quantity || draft.note !== initial(line).note

function CountDetail() {
  const { colors } = useTheme()
  const { width, height } = useWindowDimensions()
  const desktop = width >= 900
  const [reportOpen, setReportOpen] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [filter, setFilter] = useState("")
  const [sort, setSort] = useState<Sort>({ key: "name", direction: "asc" })
  const toast = useToast()
  const qc = useQueryClient()
  const { id } = useLocalSearchParams<{ id: string }>()
  const q = useApi<CountRecord>(`/counts/${id}`)
  const bins = useApi<BinOption[]>(
    `/bins?warehouse_id=${q.data?.warehouse_id || "QLD"}`,
  )
  const [draft, setDraft] = useState<Record<string, Draft>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [search, setSearch] = useState("")
  const [product, setProduct] = useState<{
    id: string
    name: string
    sku: string
  } | null>(null)
  const [bin, setBin] = useState<string[]>([])
  const [quantity, setQuantity] = useState("")
  const [note, setNote] = useState("")
  const products = useApi<any[]>(
    adding
      ? `/products?warehouse_id=${q.data?.warehouse_id || "QLD"}&q=${encodeURIComponent(search)}`
      : null,
  )
  const c = q.data
  const active = c?.lines.find((line) => line.id === selected)
  const lineState = (line: CountLine) => {
    const value = draft[line.id] || initial(line)
    const variance =
      value.quantity === "" ? null : Number(value.quantity) - line.expected
    return {
      counted: value.quantity === "" ? null : Number(value.quantity),
      variance,
      status: changed(line, value)
        ? "Unsaved"
        : line.counted === null
          ? "Pending"
          : variance
            ? "Variance"
            : "Recorded",
    }
  }
  const visibleLines = sortRows(
    (c?.lines || []).filter((line) =>
      `${line.name} ${line.sku} ${line.bin_code}`
        .toLowerCase()
        .includes(filter.toLowerCase()),
    ),
    sort,
    (line, key) => {
      if (["counted", "variance", "status"].includes(key))
        return lineState(line)[key as "counted" | "variance" | "status"]
      return line[key as "name" | "bin_code" | "expected"]
    },
  )
  const dirty =
    c?.lines.some((line) => draft[line.id] && changed(line, draft[line.id])) ||
    false
  const done = c?.lines.filter((line) => line.counted !== null).length || 0
  const run = async (key: string, action: () => Promise<void>) => {
    if (busy) return
    setBusy(key)
    try {
      await action()
    } catch (error: any) {
      toast(error.message, "error")
    } finally {
      setBusy(null)
    }
  }
  const save = (line: CountLine) =>
    run(line.id, async () => {
      const value = draft[line.id] || initial(line)
      await api(`/counts/${id}/lines`, {
        method: "POST",
        body: {
          line_id: line.id,
          counted: Number(value.quantity),
          note: value.note,
          expected_counted: line.counted,
        },
      })
      await q.refetch()
      setDraft((current) => {
        const next = { ...current }
        delete next[line.id]
        return next
      })
    })
  return (
    <View
      style={{ flex: 1, backgroundColor: colors.surface }}
      testID="count-detail-screen"
    >
      {reportOpen && c && (
        <VarianceSummary
          countId={c.id}
          count={c}
          disabled={dirty || !!busy}
          onClose={() => setReportOpen(false)}
        />
      )}
      <Header
        title={c?.number || "Count"}
        subtitle={c ? `${c.name} · ${c.warehouse_id}` : undefined}
        right={c && <StatusPill status={c.status} />}
      />
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={(q.error as Error).message} onRetry={q.refetch} />
      ) : (
        c && (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              padding: spacing.lg,
              gap: spacing.md,
              paddingBottom: 48,
            }}
          >
            <Row
              style={{
                flexWrap: "wrap",
                backgroundColor: colors.surfaceTertiary,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 8,
                padding: spacing.sm,
              }}
            >
              <Label>
                {done}/{c.lines.length} items recorded
              </Label>
              <Button
                title="Print / save PDF"
                variant="ghost"
                icon="printer-outline"
                disabled={dirty || !!busy}
                onPress={() => {
                  void printCount(c).catch((error) =>
                    toast(error.message, "error"),
                  )
                }}
              />
              <Button
                testID="count-variance-summary"
                title="Variance summary"
                variant="secondary"
                compact
                icon="table"
                onPress={() => setReportOpen(true)}
              />
              {c.status === "open" && (
                <Button
                  variant="ghost"
                  icon="plus"
                  title="Add found item"
                  onPress={() => setAdding(true)}
                />
              )}
            </Row>
            {dirty && (
              <Body>
                Save your changed items before printing, downloading or posting.
              </Body>
            )}
            <View
              style={{
                backgroundColor: colors.surfaceSecondary,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 8,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  padding: spacing.md,
                  backgroundColor: colors.surfaceTertiary,
                  gap: spacing.sm,
                }}
              >
                <Label>Count inventory · {visibleLines.length} items</Label>
                <Field
                  placeholder="Search product, SKU or bin"
                  value={filter}
                  onChangeText={setFilter}
                  testID="count-search"
                />
              </View>
              <ScrollView
                testID="count-table-scroll"
                nestedScrollEnabled
                stickyHeaderIndices={desktop ? [0] : []}
                style={
                  desktop
                    ? { maxHeight: Math.max(280, height * 0.65) }
                    : undefined
                }
              >
                {desktop && (
                  <Row
                    style={{
                      padding: spacing.md,
                      borderBottomWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.surfaceTertiary,
                    }}
                  >
                    <View style={{ flex: 3 }}>
                      <SortHeader
                        label="Product / SKU"
                        field="name"
                        sort={sort}
                        onSort={setSort}
                      />
                    </View>
                    <View style={{ flex: 2 }}>
                      <SortHeader
                        label="Location"
                        field="bin_code"
                        sort={sort}
                        onSort={setSort}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <SortHeader
                        label="System"
                        field="expected"
                        sort={sort}
                        onSort={setSort}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <SortHeader
                        label="Counted"
                        field="counted"
                        sort={sort}
                        onSort={setSort}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <SortHeader
                        label="Variance"
                        field="variance"
                        sort={sort}
                        onSort={setSort}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <SortHeader
                        label="Status"
                        field="status"
                        sort={sort}
                        onSort={setSort}
                      />
                    </View>
                  </Row>
                )}
                {visibleLines.map((line) => {
                  const value = draft[line.id] || initial(line)
                  const unsaved = changed(line, value)
                  const variance =
                    value.quantity === ""
                      ? null
                      : Number(value.quantity) - line.expected
                  const status = unsaved
                    ? "Unsaved"
                    : line.counted === null
                      ? "Pending"
                      : variance
                        ? "Variance"
                        : "Recorded"
                  return (
                    <Pressable
                      key={line.id}
                      testID={`count-line-${line.sku}-${line.bin_code}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${line.name}, ${line.bin_code}, ${status}`}
                      onPress={() => setSelected(line.id)}
                      style={({ pressed, hovered }) => ({
                        padding: spacing.md,
                        borderBottomWidth: 1,
                        borderColor: colors.border,
                        backgroundColor:
                          pressed || hovered
                            ? colors.surfaceTertiary
                            : colors.surfaceSecondary,
                        gap: spacing.sm,
                      })}
                    >
                      <Row style={{ alignItems: "center" }}>
                        <View style={{ flex: 3, gap: 4 }}>
                          <Body style={{ fontWeight: "700" }}>{line.name}</Body>
                          <Label>
                            {line.sku}
                            {line.found ? " · Found item" : ""}
                            {line.note ? " · Note" : ""}
                          </Label>
                        </View>
                        {desktop ? (
                          <>
                            <Body style={{ flex: 2 }}>{line.bin_code}</Body>
                            <Body style={{ flex: 1 }}>{line.expected}</Body>
                            <Body style={{ flex: 1 }}>
                              {value.quantity || "—"}
                            </Body>
                            <Body
                              style={{
                                flex: 1,
                                color: variance ? colors.warning : colors.muted,
                              }}
                            >
                              {variance === null
                                ? "—"
                                : variance > 0
                                  ? `+${variance}`
                                  : variance}
                            </Body>
                          </>
                        ) : null}
                        <Label
                          style={{
                            flex: desktop ? 1 : undefined,
                            color:
                              unsaved || variance
                                ? colors.warning
                                : colors.muted,
                          }}
                        >
                          {status} ›
                        </Label>
                      </Row>
                      {!desktop && (
                        <Label>
                          {line.bin_code} · System {line.expected} · Counted{" "}
                          {value.quantity || "—"}
                        </Label>
                      )}
                    </Pressable>
                  )
                })}
                {!visibleLines.length && (
                  <View style={{ padding: spacing.lg }}>
                    <Body>No matching count items.</Body>
                  </View>
                )}
              </ScrollView>
            </View>
            {c.status === "open" && (
              <Button
                title="Complete & post"
                disabled={dirty || !!busy || done < c.lines.length}
                loading={busy === "complete"}
                onPress={() =>
                  run("complete", async () => {
                    await api(`/counts/${id}/complete`, { method: "POST" })
                    await qc.invalidateQueries()
                    toast("Count completed and stock updated")
                  })
                }
              />
            )}
          </ScrollView>
        )
      )}
      <CountItemDrawer
        visible={!!active}
        onClose={() => setSelected(null)}
        title={active?.name || "Item details"}
        subtitle={active ? `${active.sku} · ${active.bin_code}` : ""}
      >
        {active &&
          (() => {
            const value = draft[active.id] || initial(active)
            const edit = (part: Partial<Draft>) =>
              setDraft((current) => ({
                ...current,
                [active.id]: { ...value, ...part },
              }))
            return (
              <>
                <Row>
                  <View style={{ flex: 1 }}>
                    <Label>System quantity</Label>
                    <Body>{active.expected}</Body>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Label>Variance</Label>
                    <Body>
                      {value.quantity === ""
                        ? "Not counted"
                        : Number(value.quantity) - active.expected}
                    </Body>
                  </View>
                </Row>
                {active.found && <Label>Found item</Label>}
                {c?.status === "open" ? (
                  <>
                    <Field
                      label="Counted quantity"
                      testID="count-item-quantity"
                      editable={!busy}
                      keyboardType="number-pad"
                      value={value.quantity}
                      onChangeText={(text) =>
                        edit({ quantity: text.replace(/\D/g, "") })
                      }
                    />
                    <Field
                      label="Notes / missing or misplaced item"
                      testID="count-item-note"
                      editable={!busy}
                      multiline
                      value={value.note}
                      onChangeText={(text) => edit({ note: text })}
                      maxLength={2000}
                    />
                    <Button
                      title="Save item"
                      loading={busy === active.id}
                      disabled={
                        !!busy ||
                        value.quantity === "" ||
                        !changed(active, value)
                      }
                      onPress={() => save(active)}
                    />
                    {changed(active, value) && (
                      <Label>
                        Unsaved changes · kept while you review another item
                      </Label>
                    )}
                  </>
                ) : (
                  <>
                    <Body>Counted: {active.counted}</Body>
                    <Body>{active.note || "No notes recorded."}</Body>
                  </>
                )}
                {active.counted_at && !changed(active, value) && (
                  <Label>
                    Updated {new Date(active.counted_at).toLocaleString()}
                  </Label>
                )}
              </>
            )
          })()}
      </CountItemDrawer>
      <Sheet visible={adding} onClose={() => setAdding(false)}>
        <Body style={{ fontWeight: "700" }}>Record a found item</Body>
        <Body>
          Choose an existing SKU and its actual bin. Stock changes only when the
          count is completed.
        </Body>
        <Field
          label="Find product / SKU"
          value={search}
          onChangeText={setSearch}
        />
        <ScrollView style={{ maxHeight: 180 }}>
          {(products.data || []).slice(0, 30).map((item) => (
            <Button
              key={item.id}
              title={`${item.name} · ${item.sku}${product?.id === item.id ? " ✓" : ""}`}
              onPress={() => setProduct(item)}
            />
          ))}
        </ScrollView>
        <BinSelector
          bins={(bins.data || []).filter(
            (item) =>
              c?.type !== "cycle" ||
              (c.bin_ids || c.lines.map((line) => line.bin_id)).includes(
                item.id,
              ),
          )}
          selected={bin}
          onChange={setBin}
        />
        <Field
          label="Quantity found"
          keyboardType="number-pad"
          value={quantity}
          onChangeText={(text) => setQuantity(text.replace(/\D/g, ""))}
        />
        <Field
          label="Finding / note"
          value={note}
          multiline
          onChangeText={setNote}
          maxLength={2000}
        />
        <Button
          title="Add to count"
          disabled={!product || !bin.length || quantity === "" || !!busy}
          loading={busy === "found"}
          onPress={() =>
            run("found", async () => {
              await api(`/counts/${id}/found`, {
                method: "POST",
                body: {
                  product_id: product!.id,
                  bin_id: bin[0],
                  counted: Number(quantity),
                  note,
                },
              })
              await q.refetch()
              setAdding(false)
              setProduct(null)
              setQuantity("")
              setNote("")
              setBin([])
            })
          }
        />
        <Button title="Cancel" onPress={() => setAdding(false)} />
      </Sheet>
    </View>
  )
}
export default function FeatureScreen() {
  return (
    <FeatureGate feature="stocktake">
      <CountDetail />
    </FeatureGate>
  )
}
