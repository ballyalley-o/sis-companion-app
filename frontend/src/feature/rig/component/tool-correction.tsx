import { useRouter } from "expo-router"
import { useState } from "react"
import { randomUUID } from "expo-crypto"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { Body, Button, Field, H3, Sheet, useToast } from "component/ui"

type Tool = {
  tool_id: string
  name: string
  code: string
  unit: string
  locations: { bin_id: string; bin_code: string; rig_quantity: number }[]
}
export function ToolCorrection({ id, item }: { id: string; item: Tool }) {
  const [open, setOpen] = useState(false),
    [bin, setBin] = useState("")
  const [quantity, setQuantity] = useState(""),
    [note, setNote] = useState("")
  const [ref, setRef] = useState(""),
    [review, setReview] = useState(false),
    [busy, setBusy] = useState(false)
  const router = useRouter()
  const [expected, setExpected] = useState(0)
  const [locked, setLocked] = useState(false)
  const query = useQueryClient(),
    toast = useToast()
  const source = item.locations.find((row) => row.bin_id === bin)
  const valid =
    !!source &&
    quantity.trim() !== "" &&
    Number.isFinite(Number(quantity)) &&
    Number(quantity) >= 0 &&
    Number(quantity) <= 1e9 &&
    Number(quantity) !== expected &&
    note.trim().length >= 3
  const save = async () => {
    if (!valid || busy) return
    setBusy(true)
    setLocked(true)
    try {
      await api(`/rig-accounts/${id}/tools/correction`, {
        method: "POST",
        body: {
          tool_id: item.tool_id,
          bin_id: bin,
          expected_quantity: expected,
          quantity: Number(quantity),
          note,
          client_ref: ref,
          confirm: true,
        },
      })
      setOpen(false)
      void query.invalidateQueries()
      toast("Rig tool quantity corrected")
    } catch (error) {
      if ((error as { status?: number })?.status === 409) void query.invalidateQueries()
      toast(error instanceof Error ? error.message : "Could not correct quantity", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button
        compact
        title="Edit tool details"
        variant="ghost"
        onPress={() => router.push({ pathname: "/tool", params: { code: item.code } })}
      />
      <Button
        compact
        title="Edit quantity"
        variant="ghost"
        onPress={() => {
          setOpen(true)
          setBin(item.locations[0]?.bin_id || "")
          setExpected(item.locations[0]?.rig_quantity || 0)
          setQuantity(String(item.locations[0]?.rig_quantity || 0))
          setNote("")
          setReview(false)
          setLocked(false)
          setRef(randomUUID())
        }}
      />
      <Sheet
        visible={open}
        onClose={() => {
          if (!busy) setOpen(false)
        }}
        header={<H3>Edit {item.code} quantity</H3>}
      >
        <Body>{item.name}</Body>
        {!review &&
          item.locations.map((row) => (
            <Button
              key={row.bin_id}
              compact
              disabled={locked}
              variant={row.bin_id === bin ? "secondary" : "ghost"}
              title={`${row.bin_code} · ${row.rig_quantity} ${item.unit}`}
              onPress={() => {
                setBin(row.bin_id)
                setExpected(row.rig_quantity)
                setQuantity(String(row.rig_quantity))
              }}
            />
          ))}
        <Field
          label="Correct quantity with this rig"
          value={quantity}
          onChangeText={setQuantity}
          editable={!review && !locked}
          keyboardType="decimal-pad"
        />
        <Field
          label="Correction reason"
          value={note}
          onChangeText={setNote}
          editable={!review && !locked}
        />
        <Body>
          {expected} → {quantity || "—"} {item.unit}.{" "}
          {bin
            ? "The difference is rebalanced against this warehouse bin."
            : "Existing balance correction only; warehouse stock stays unchanged."}{" "}
          Previous history is retained.
        </Body>
        {review ? (
          <>
            <Button
              title={locked ? "Retry correction" : "Confirm correction"}
              disabled={!valid || busy}
              loading={busy}
              onPress={save}
            />
            {!locked && <Button title="Edit" variant="ghost" onPress={() => setReview(false)} />}
          </>
        ) : (
          <Button title="Review correction" disabled={!valid} onPress={() => setReview(true)} />
        )}
        <Button title="Close" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
      </Sheet>
    </>
  )
}
