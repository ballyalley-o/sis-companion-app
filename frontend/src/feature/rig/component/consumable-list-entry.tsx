import { saveConsumableEntries, type ConsumableEntry } from "./consumable-entry-save"
import { useState } from "react"
import { View } from "react-native"
import { randomUUID } from "expo-crypto"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { Body, Button, Field, H3, Row, Sheet, ErrorState, Loading, useToast } from "component/ui"

type Product = { id: string; name: string; sku: string; unit: string }
type Entry = ConsumableEntry
export function ConsumableListEntry({ id, warehouse, balances = [] }: { id: string; warehouse: string; balances?: { product_id: string; quantity: number }[] }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [rows, setRows] = useState<Entry[]>([])
  const [note, setNote] = useState("")
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const query = useQueryClient(),
    toast = useToast()
  const products = useApi<Product[]>(
    open && !review && !submitted && search.trim().length >= 2
      ? `/products?warehouse_id=${encodeURIComponent(warehouse)}&q=${encodeURIComponent(search.trim())}`
      : null,
  )
  const valid =
    rows.length > 0 &&
    note.trim().length >= 3 &&
    rows.every(
      (row) =>
        Number.isFinite(Number(row.quantity)) &&
        Number(row.quantity) > 0 &&
        Number(row.quantity) <= 1e9,
    )
  const save = async () => {
    if (!valid || busy) return
    setBusy(true)
    setSubmitted(true)
    const results = await saveConsumableEntries(
      rows,
      (row) =>
        api(`/rig-accounts/${id}/consumables/movement`, {
          method: "POST",
          body: {
            action: "allocate",
            source: "existing",
            product_id: row.id,
            bin_id: "",
            quantity: Number(row.quantity),
            note,
            client_ref: row.ref,
            confirm: true,
          },
        }),
      setRows,
    )
    void query.invalidateQueries()
    setBusy(false)
    if (results.every((row) => row.saved)) {
      setOpen(false)
      setRows([])
      setNote("")
      setReview(false)
      setSubmitted(false)
      toast("Rig consumable list saved")
    }
  }
  return (
    <>
      <Button
        compact
        title="Add multiple items"
        variant="secondary"
        disabled={!warehouse}
        onPress={() => setOpen(true)}
      />
      <Sheet
        visible={open}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
        header={
          <Row>
            <H3>Existing rig consumable list</H3>
            <Button title="Close" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
          </Row>
        }
      >
        <Body>
          Record items already carried by this rig. Warehouse stock is not deducted again.
        </Body>
        {!review && !submitted && (
          <>
            <Field label="Find product" value={search} onChangeText={setSearch} />
            {products.isLoading && <Loading />}
            {products.isError && (
              <ErrorState message={products.error.message} onRetry={products.refetch} />
            )}
            {products.data?.slice(0, 8).map((item) => (
              <Button
                key={item.id}
                compact
                title={`${item.name} · ${item.sku} · Already with rig: ${balances.find((balance) => balance.product_id === item.id)?.quantity || 0} ${item.unit}`}
                disabled={rows.some((row) => row.id === item.id)}
                variant="ghost"
                onPress={() => {
                  setRows((current) => [...current, { ...item, quantity: "1", ref: randomUUID() }])
                  setSearch("")
                }}
              />
            ))}
          </>
        )}
        {rows.map((row) => (
          <View key={row.id} style={{ paddingVertical: 6, gap: 4 }}>
            <Row>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Body style={{ fontSize: 13 }}>{row.name}</Body>
                <Body style={{ fontSize: 11 }}>
                  {row.sku} · {row.unit}
                  {!row.saved && ` · Already recorded: ${balances.find((balance) => balance.product_id === row.id)?.quantity || 0} · After adding: ${(balances.find((balance) => balance.product_id === row.id)?.quantity || 0) + Number(row.quantity || 0)}`}
                </Body>
              </View>
              {review || submitted ? (
                <Body>
                  {row.quantity} {row.unit} {row.saved ? "· Saved" : ""}
                </Body>
              ) : (
                <View style={{ width: 88 }}>
                  <Field
                    accessibilityLabel={`Quantity for ${row.name}`}
                    value={row.quantity}
                    keyboardType="decimal-pad"
                    onChangeText={(value) =>
                      setRows((current) =>
                        current.map((entry) =>
                          entry.id === row.id ? { ...entry, quantity: value } : entry,
                        ),
                      )
                    }
                  />
                </View>
              )}
              {!review && !submitted && (
                <Button
                  compact
                  title="Remove"
                  variant="ghost"
                  onPress={() =>
                    setRows((current) => current.filter((entry) => entry.id !== row.id))
                  }
                />
              )}
            </Row>
            {row.error && <Body style={{ fontSize: 12 }}>{row.error}</Body>}
          </View>
        ))}
        <Body style={{ fontSize: 12 }}>
          {rows.length} item lines · Quantities use each product’s unit.
        </Body>
        <Field
          label="Reason / condition note"
          value={note}
          onChangeText={setNote}
          editable={!submitted && !review}
        />
        {review ? (
          <>
            <Button
              title={submitted ? "Retry unsaved items" : "Confirm list"}
              disabled={!valid || busy}
              loading={busy}
              onPress={save}
            />
            {!submitted && (
              <Button title="Edit list" variant="ghost" onPress={() => setReview(false)} />
            )}
          </>
        ) : (
          <Button
            title="Review consumable list"
            disabled={!valid}
            onPress={() => setReview(true)}
          />
        )}
      </Sheet>
    </>
  )
}
