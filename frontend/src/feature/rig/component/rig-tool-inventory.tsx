import { useState } from "react"
import { randomUUID } from "expo-crypto"
import { View, useWindowDimensions } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { useApi, fmtDate } from "lib/hook"
import { isStaff, useAuth } from "state/auth"
import {
  Body,
  Button,
  Card,
  ErrorState,
  Field,
  H3,
  Label,
  Loading,
  Row,
  Sheet,
  useToast,
} from "component/ui"

type Location = {
  bin_id: string
  bin_code: string
  available_quantity: number
  rig_quantity: number
  active: boolean
}
type Tool = {
  tool_id: string
  name: string
  code: string
  unit: string
  warehouse_quantity: number
  available_quantity: number
  rig_quantity: number
  all_rig_quantity: number
  total_quantity: number
  locations: Location[]
}
type Summary = {
  warehouse_id: string
  items: Tool[]
  history: {
    id: string
    at: string
    type: string
    tool_name: string
    delta: number
    bin_code: string
    user_name: string
    note: string
  }[]
}
export function RigToolInventory({ id }: { id: string }) {
  const q = useApi<Summary>(`/rig-accounts/${id}/tools`)
  const { user } = useAuth()
  const staff = isStaff(user),
    desktop = useWindowDimensions().width >= 900
  const query = useQueryClient(),
    toast = useToast()
  const [search, setSearch] = useState("")
  const [browse, setBrowse] = useState(false)
  const [action, setAction] = useState<{
    item: Tool
    kind: "allocate" | "return"
    ref: string
  } | null>(null)
  const [bin, setBin] = useState("")
  const [quantity, setQuantity] = useState("1")
  const [note, setNote] = useState("")
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const start = (item: Tool, kind: "allocate" | "return") => {
    setAction({ item, kind, ref: randomUUID() })
    setBin("")
    setQuantity("1")
    setNote("")
    setReview(false)
  }
  const locations =
    action?.item.locations.filter(
      (l) =>
        l.active && (action.kind === "allocate" ? l.available_quantity > 0 : l.rig_quantity > 0),
    ) || []
  const selected = locations.find((l) => l.bin_id === bin)
  const maximum = selected
    ? action?.kind === "allocate"
      ? selected.available_quantity
      : selected.rig_quantity
    : 0
  const valid =
    Number.isFinite(Number(quantity)) &&
    Number(quantity) > 0 &&
    Number(quantity) <= maximum &&
    note.trim().length >= 3
  const save = async () => {
    if (!action || !valid || busy) return
    setBusy(true)
    try {
      await api(`/rig-accounts/${id}/tools/movement`, {
        method: "POST",
        body: {
          tool_id: action.item.tool_id,
          bin_id: bin,
          quantity: Number(quantity),
          note: note.trim(),
          action: action.kind,
          client_ref: action.ref,
          confirm: true,
        },
      })
      setAction(null)
      await query.invalidateQueries()
      toast("Tool movement recorded; tool inventory and rig quantities updated")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not move tools", "error")
    } finally {
      setBusy(false)
    }
  }
  if (q.isLoading) return <Loading />
  if (q.isError) return <ErrorState message={q.error.message} onRetry={q.refetch} />
  const items = (q.data?.items || []).filter(
    (item) =>
      (browse || search.trim() || item.rig_quantity > 0) &&
      `${item.name} ${item.code}`.toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <View style={{ gap: 16 }}>
      <H3>Tool inventory</H3>
      <Body>
        Reusable tools from the separate tool inventory. Quantities below cover{" "}
        {q.data?.warehouse_id}. Total owned = warehouse + all rig holdings in this warehouse.
      </Body>
      <Field
        label="Find tool or tool code"
        value={search}
        onChangeText={setSearch}
        testID="rig-tool-search"
      />
      <Button
        title={browse ? "Show this rig’s tools" : "Browse tool inventory"}
        variant="secondary"
        onPress={() => setBrowse(!browse)}
      />
      {desktop && (
        <Row>
          <Label style={{ flex: 2 }}>Tool / code</Label>
          <Label style={{ flex: 1 }}>Warehouse / available</Label>
          <Label style={{ flex: 1 }}>This rig / all rigs</Label>
          <Label style={{ flex: 1 }}>Total owned</Label>
          <Label style={{ flex: 2 }}>Action</Label>
        </Row>
      )}
      {items.map((item) => (
        <Card key={item.tool_id}>
          <View
            style={{
              flexDirection: desktop ? "row" : "column",
              gap: 12,
              alignItems: desktop ? "center" : undefined,
            }}
          >
            <View style={{ flex: desktop ? 2 : undefined }}>
              <H3>{item.name}</H3>
              <Body>
                {item.code} · {item.unit}
              </Body>
            </View>
            <Body style={{ flex: desktop ? 1 : undefined }}>
              {!desktop && "Warehouse / available: "}
              {item.warehouse_quantity} / {item.available_quantity}
            </Body>
            <Body style={{ flex: desktop ? 1 : undefined }}>
              {!desktop && "This rig / all rigs: "}
              {item.rig_quantity} / {item.all_rig_quantity}
            </Body>
            <Body style={{ flex: desktop ? 1 : undefined }}>
              {!desktop && "Total owned: "}
              {item.total_quantity}
            </Body>
            {staff && (
              <View style={{ flex: desktop ? 2 : undefined, gap: 8 }}>
                <Button
                  title="Allocate"
                  variant="secondary"
                  disabled={item.available_quantity <= 0}
                  onPress={() => start(item, "allocate")}
                />
                <Button
                  title="Return"
                  variant="secondary"
                  disabled={item.rig_quantity <= 0}
                  onPress={() => start(item, "return")}
                />
              </View>
            )}
          </View>
        </Card>
      ))}
      {!items.length && (
        <Body>
          No linked tools found. Browse tool inventory to allocate reusable tools. Existing
          free-text tool lists remain under Consumable &amp; contents and do not change inventory.
        </Body>
      )}
      <H3>Movement history · latest 100</H3>
      {q.data?.history.map((event) => (
        <Card key={event.id}>
          <Body>
            {event.type === "rig_tool_allocate" ? "Allocated" : "Returned"} · {event.tool_name} ·{" "}
            {Math.abs(event.delta)} · {event.bin_code}
          </Body>
          <Body>
            {fmtDate(event.at)} · {event.user_name} · {event.note}
          </Body>
        </Card>
      ))}
      {!q.data?.history.length && <Body>No tool movements recorded.</Body>}
      <Sheet
        visible={!!action}
        onClose={() => {
          if (!busy) setAction(null)
        }}
        header={
          <Row>
            <H3>{action?.kind === "return" ? "Return tool" : "Allocate tool"}</H3>
            <Button title="Close" variant="ghost" disabled={busy} onPress={() => setAction(null)} />
          </Row>
        }
      >
        {action && (
          <View style={{ gap: 16 }}>
            <H3>{action.item.name}</H3>
            <Body>{action.item.code}</Body>
            <Body>
              {action.kind === "return"
                ? "Return to the original warehouse bin. To store elsewhere, reconcile both bins in Tool → Manage quantity after returning."
                : "Confirm physical handover to the rig. Warehouse tool quantity decreases immediately."}
            </Body>
            {!review ? (
              <>
                <Label>Select {action.kind === "return" ? "return" : "source"} bin</Label>
                {locations.map((location) => (
                  <Button
                    key={location.bin_id}
                    title={`${bin === location.bin_id ? "✓ " : ""}${location.bin_code} · ${action.kind === "allocate" ? location.available_quantity : location.rig_quantity} ${action.item.unit}`}
                    variant="secondary"
                    onPress={() => setBin(location.bin_id)}
                  />
                ))}
                <Field
                  label={`Quantity (${action.item.unit})`}
                  value={quantity}
                  onChangeText={setQuantity}
                  keyboardType="decimal-pad"
                />
                <Field label="Reason / condition note" value={note} onChangeText={setNote} />
                <Button title="Review movement" disabled={!valid} onPress={() => setReview(true)} />
              </>
            ) : (
              <>
                <Body>
                  {action.kind === "allocate" ? "Allocate" : "Return"} {quantity} {action.item.unit}{" "}
                  · {selected?.bin_code}
                </Body>
                <Body>{note}</Body>
                <Body>
                  Warehouse change: {action.kind === "allocate" ? "−" : "+"}
                  {quantity}. Rig change: {action.kind === "allocate" ? "+" : "−"}
                  {quantity}. Total owned stays unchanged.
                </Body>
                <Button title="Confirm movement" loading={busy} onPress={save} />
                <Button
                  title="Edit"
                  variant="ghost"
                  disabled={busy}
                  onPress={() => setReview(false)}
                />
              </>
            )}
          </View>
        )}
      </Sheet>
    </View>
  )
}
