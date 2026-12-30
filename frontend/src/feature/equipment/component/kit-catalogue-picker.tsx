import { Body, Button, ErrorState, Field, Loading, Row } from "component/ui"
import { useApi } from "lib/hook"
import { useState } from "react"
import { ScrollView, View } from "react-native"

import type { Tool } from "feature/tool/model/inventory-list"
type Source = "stock" | "tool" | "equipment"
type Asset = {
  id: string
  code: string
  name: string
  display_status: string
  serial_number?: string
}
type Product = {
  id: string
  sku: string
  name: string
  unit: string
  totals: Record<string, number>
}
export function KitCataloguePicker({
  warehouse,
  parentId,
  disabled,
  onSelect,
}: {
  warehouse?: string
  parentId?: string
  disabled: boolean
  onSelect: (product: Pick<Product, "id" | "name" | "sku">, source: Source) => boolean
}) {
  const [source, setSource] = useState<Source | null>(null)
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [duplicate, setDuplicate] = useState(false)
  const term = search.trim().toLowerCase()
  const ready = term.length >= 2 && !!warehouse
  const wh = `warehouse_id=${encodeURIComponent(warehouse || "")}`
  const filter = `q=${encodeURIComponent(term)}&${wh}`
  const stock = useApi<Product[]>(ready && source === "stock" ? `/products?${filter}` : null)
  const tools = useApi<{ items: Tool[] }>(ready && source === "tool" ? `/tools?${wh}` : null)
  const equipment = useApi<{ items: Asset[]; has_more: boolean }>(
    ready && source === "equipment"
      ? `/equipment-record?view=registry&${filter}&page=${page}`
      : null
  )
  const product = source === "tool" ? tools : source === "equipment" ? equipment : stock
  const rows = !ready
    ? []
    : source === "tool"
    ? (tools.data?.items || [])
        .filter((t) =>
          [t.name, t.code, ...(t.aliases || [])].some((v) => v.toLowerCase().includes(term))
        )
        .map((t) => ({
          id: t.tool_id,
          name: t.name,
          sku: t.code,
          detail: `${t.available_quantity} ${t.unit} available`,
        }))
    : source === "equipment"
    ? (equipment.data?.items || [])
        .filter((e) => e.id !== parentId)
        .map((e) => ({
          id: e.id,
          name: e.name,
          sku: e.code,
          detail: [e.serial_number, e.display_status].filter(Boolean).join(" · "),
        }))
    : (stock.data || []).map((p) => ({
        ...p,
        detail: `${p.totals?.[warehouse!] || 0} ${p.unit} available`,
      }))
  const more = source === "equipment" ? equipment.data?.has_more : rows.length > page * 25
  return (
    <View style={{ gap: 8 }}>
      <Row style={{ flexWrap: "wrap" }}>
        {(["stock", "tool", "equipment"] as const).map((kind) => (
          <Button
            key={kind}
            compact
            title={source === kind ? `Close ${kind} search` : `Add from ${kind}`}
            variant="secondary"
            disabled={disabled}
            testID={`kit-${kind}-open`}
            onPress={() => {
              setSearch("")
              setDuplicate(false)
              setPage(1)
              setSource(source === kind ? null : kind)
            }}
          />
        ))}
      </Row>
      {source && (
        <>
          <Body>
            {!warehouse
              ? "Select a warehouse first."
              : source === "stock"
              ? "Choose what to take at sign-out. Saving the checklist does not deduct stock."
              : source === "tool"
              ? "Set the expected quantity here. Record any movement separately in Tool."
              : "Each Kit ID counts as one asset. Allocate or sign it out separately when handed over."}
          </Body>
          <Field
            label={`Find ${source}`}
            value={search}
            onChangeText={(value) => {
              setPage(1)
              setSearch(value)
              setDuplicate(false)
            }}
            placeholder="Type at least 2 characters of a name or code"
            testID={`kit-${source}-search`}
          />
          {product.isFetching && <Loading />}
          {product.isError && (
            <ErrorState message={product.error.message} onRetry={product.refetch} />
          )}
          {duplicate && <Body>This item is already in the kit. Edit its existing row.</Body>}
          <ScrollView
            style={{ maxHeight: 220 }}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {(source === "equipment" ? rows : rows.slice((page - 1) * 25, page * 25)).map((row) => (
              <Row key={row.id}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Body>{row.name}</Body>
                  <Body>
                    {row.sku} · {row.detail}
                  </Body>
                </View>
                <Button
                  title="Select"
                  variant="ghost"
                  onPress={() => {
                    if (onSelect(row, source)) {
                      setSource(null)
                      setSearch("")
                      setDuplicate(false)
                    } else setDuplicate(true)
                  }}
                />
              </Row>
            ))}
            {search.trim().length >= 2 && product.isSuccess && !rows.length && (
              <Body>No matching items.</Body>
            )}
          </ScrollView>
          {(page > 1 || more) && (
            <Row>
              <Button
                compact
                title="Previous"
                disabled={page === 1}
                onPress={() => setPage(page - 1)}
              />
              <Button compact title="Next" disabled={!more} onPress={() => setPage(page + 1)} />
            </Row>
          )}
        </>
      )}
    </View>
  )
}
