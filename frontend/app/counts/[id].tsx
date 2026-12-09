import { FeatureGate } from "component/feature-gate"
import { useState } from "react"
import { ScrollView, View } from "react-native"
import { useLocalSearchParams } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import {
  Body,
  Button,
  Card,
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
import { BinSelector, BinOption } from "feature/warehouse/component/bin-selector"
import { CountLine, CountRecord } from "feature/count/model/report"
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
  const toast = useToast()
  const qc = useQueryClient()
  const { id } = useLocalSearchParams<{ id: string }>()
  const q = useApi<CountRecord>(`/counts/${id}`)
  const bins = useApi<BinOption[]>(`/bins?warehouse_id=${q.data?.warehouse_id || "QLD"}`)
  const [draft, setDraft] = useState<Record<string, Draft>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [search, setSearch] = useState("")
  const [product, setProduct] = useState<{ id: string; name: string; sku: string } | null>(null)
  const [bin, setBin] = useState<string[]>([])
  const [quantity, setQuantity] = useState("")
  const [note, setNote] = useState("")
  const products = useApi<any[]>(
    adding
      ? `/products?warehouse_id=${q.data?.warehouse_id || "QLD"}&q=${encodeURIComponent(search)}`
      : null,
  )
  const c = q.data
  const dirty = c?.lines.some((line) => draft[line.id] && changed(line, draft[line.id])) || false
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
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="count-detail-screen">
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
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 48 }}
          >
            <Row style={{ flexWrap: "wrap" }}>
              <Label>
                {done}/{c.lines.length} items recorded
              </Label>
              <Button
                title="Print / save PDF"
                disabled={dirty || !!busy}
                onPress={() => {
                  void printCount(c).catch((error) => toast(error.message, "error"))
                }}
              />
              {c.status === "open" && (
                <Button title="Add found item" onPress={() => setAdding(true)} />
              )}
            </Row>
            {dirty && <Body>Save your changed items before printing or posting.</Body>}
            {c.lines.map((line) => {
              const value = draft[line.id] || initial(line)
              const edit = (part: Partial<Draft>) =>
                setDraft((current) => ({ ...current, [line.id]: { ...value, ...part } }))
              return (
                <Card key={line.id} style={{ gap: spacing.sm }} testID={`count-line-${line.sku}-${line.bin_code}`}>
                  <Body style={{ fontWeight: "700" }}>{line.name}</Body>
                  <Label>
                    {line.sku} · {line.bin_code}
                    {line.found ? " · Found item" : ""}
                  </Label>
                  <Body>
                    System: {line.expected} · Variance:{" "}
                    {value.quantity === "" ? "Not counted" : Number(value.quantity) - line.expected}
                  </Body>
                  {c.status === "open" ? (
                    <>
                      <Field
                        editable={!busy}
                        label="Counted quantity"
                        keyboardType="number-pad"
                        value={value.quantity}
                        onChangeText={(text) => edit({ quantity: text.replace(/\D/g, "") })}
                      />
                      <Field
                        editable={!busy}
                        label="Notes / missing or misplaced item"
                        multiline
                        value={value.note}
                        onChangeText={(text) => edit({ note: text })}
                        maxLength={2000}
                      />
                      <Button
                        title="Save item"
                        loading={busy === line.id}
                        disabled={!!busy || value.quantity === "" || !changed(line, value)}
                        onPress={() => save(line)}
                      />
                      {line.counted_at && !changed(line, value) && (
                        <Label>Updated {new Date(line.counted_at).toLocaleString()}</Label>
                      )}
                    </>
                  ) : (
                    <>
                      <Body>Counted: {line.counted}</Body>
                      {!!line.note && <Body>{line.note}</Body>}
                    </>
                  )}
                </Card>
              )
            })}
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
      <Sheet visible={adding} onClose={() => setAdding(false)}>
        <Body style={{ fontWeight: "700" }}>Record a found item</Body>
        <Body>
          Choose an existing SKU and its actual bin. Stock changes only when the count is completed.
        </Body>
        <Field label="Find product / SKU" value={search} onChangeText={setSearch} />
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
              (c.bin_ids || c.lines.map((line) => line.bin_id)).includes(item.id),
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
                body: { product_id: product!.id, bin_id: bin[0], counted: Number(quantity), note },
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
