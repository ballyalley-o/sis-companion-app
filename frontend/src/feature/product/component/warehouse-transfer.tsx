import { ArchiveEmptyAllocation, type EmptyAllocation } from "feature/product/component/archive-empty-allocation"
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  Body,
  Button,
  Card,
  Field,
  H3,
  Label,
  Row,
  Sheet,
  useToast,
} from "component/ui"
import { api, uid } from "lib/api"
import { useApi } from "lib/hook"
import { isRegionalManager, useAuth } from "state/auth"
import { spacing } from "design/theme"

export type WarehouseTransfer = {
  id: string
  number: string
  status: string
  method: string
  quantity: number
  received_quantity: number
  product_name: string
  source_warehouse: string
  destination_warehouse: string
  source_code: string
  destination_code: string
  person: string
  rig_number?: string
  freight_company?: string
  vehicle_registration?: string
  consignment_number?: string
  dispatch_date: string
  expected_arrival: string
  receipt_pending?: string
  receipts: Record<string, { request: ReceiptBody; complete?: boolean }>
}
type ReceiptBody = {
  quantity: number
  expected_received: number
  received_by: string
  note: string
  client_ref: string
}
const statusLabel: Record<string, string> = {
  draft: "Draft",
  preparing: "Reserving stock",
  ready: "Ready for dispatch",
  dispatching: "Dispatching",
  in_transit: "In transit",
  received: "Received",
  cancelling: "Cancelling",
  cancelled: "Cancelled",
}
const methodLabel: Record<string, string> = {
  delivery: "SIS delivery",
  freight: "Freight",
  rig_pickup: "Pickup by rig",
}

export function WarehouseTransferList({ productId }: { productId: string }) {
  const { user } = useAuth()
  const query = useQueryClient()
  const toast = useToast()
  const [page, setPage] = useState(1)
  const transfers = useApi<{
    items: WarehouseTransfer[]
    has_more: boolean
    total: number
  }>(`/stock-transfer?product_id=${encodeURIComponent(productId)}&page=${page}`)
  const [emptyAllocation,setEmptyAllocation]=useState<EmptyAllocation|null>(null)
  const [selected, setSelected] = useState<WarehouseTransfer | null>(null)
  const [action, setAction] = useState("")
  const [quantity, setQuantity] = useState("")
  const [person, setPerson] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<ReceiptBody | null>(null)
  const canSource = (row: WarehouseTransfer) =>
    !isRegionalManager(user) || user?.warehouse_id === row.source_warehouse
  const canReceive = (row: WarehouseTransfer) =>
    !isRegionalManager(user) || user?.warehouse_id === row.destination_warehouse
  const choose = (row: WarehouseTransfer, next: string) => {
    const retry = row.receipt_pending
      ? row.receipts[row.receipt_pending]?.request
      : null
    setSelected(row)
    setAction(next)
    setQuantity(String(retry?.quantity ?? row.quantity - row.received_quantity))
    setPerson(retry?.received_by || user?.name || "")
    setNote(retry?.note || "")
    setPending(retry || null)
  }
  const submit = async () => {
    if (!selected || busy) return
    setBusy(true)
    const receipt = pending || {
      quantity: Number(quantity),
      expected_received: selected.received_quantity,
      received_by: person.trim(),
      note: note.trim(),
      client_ref: uid(),
    }
    if (action === "receive") setPending(receipt)
    try {
      const result = await api<{empty_source_allocation?:EmptyAllocation|null}>(`/stock-transfer/${selected.id}/${action}`, {
        method: "POST",
        ...(action === "receive"
          ? { body: receipt }
          : action === "cancel"
            ? { body: { reason: note.trim() } }
            : {}),
      })
      if(action === "dispatch")setEmptyAllocation(result.empty_source_allocation || null)
      setSelected(null)
      setPending(null)
      await query.invalidateQueries()
      toast("Transfer updated · stock and history saved")
    } catch (error: any) {
      toast(
        error.message ||
          "Could not confirm the transfer. Retry the same action.",
        "error",
      )
      if (error.status && error.status < 500) {
        setPending(null)
        setSelected(null)
      }
      await query.invalidateQueries()
    } finally {
      setBusy(false)
    }
  }
  const outstanding = selected
    ? selected.quantity - selected.received_quantity
    : 0
  const validReceipt =
    Number.isInteger(Number(quantity)) &&
    Number(quantity) > 0 &&
    Number(quantity) <= outstanding &&
    !!person.trim() &&
    (Number(quantity) === outstanding || note.trim().length >= 3)
  return (
    <Card style={{ gap: spacing.md }}>
      {emptyAllocation && <ArchiveEmptyAllocation key={`${emptyAllocation.bin_id}:${emptyAllocation.warehouse_id}`} allocation={emptyAllocation} onClose={()=>setEmptyAllocation(null)}/>}
      <H3>Warehouse transfer</H3>
      <Body>
        Draft → Ready for dispatch → In transit → Received. Receipt adds stock
        only to the destination warehouse.
      </Body>
      {transfers.isLoading && <Body>Loading transfer…</Body>}
      {transfers.isError && (
        <Button
          title="Retry loading transfer"
          variant="secondary"
          onPress={() => transfers.refetch()}
        />
      )}
      {transfers.data?.total === 0 && (
        <Body>No warehouse transfer recorded.</Body>
      )}
      {transfers.data?.items.map((row) => (
        <Card key={row.id} style={{ gap: spacing.sm }}>
          <H3>
            {row.number} · {statusLabel[row.status] || row.status}
          </H3>
          <Body>
            {row.source_warehouse} / {row.source_code} →{" "}
            {row.destination_warehouse} / {row.destination_code}
          </Body>
          <Body>
            {methodLabel[row.method]} · {row.person}
            {row.rig_number ? ` · Rig ${row.rig_number}` : ""}
            {row.freight_company
              ? ` · ${row.freight_company} · ${row.consignment_number}`
              : ""}
            {row.vehicle_registration ? ` · ${row.vehicle_registration}` : ""}
          </Body>
          <Body>
            Dispatch: {row.dispatch_date} · Expected: {row.expected_arrival}
          </Body>
          <Body>
            {row.quantity} planned · {row.received_quantity} received ·{" "}
            {row.status === "in_transit"
              ? row.quantity - row.received_quantity
              : 0}{" "}
            in transit
          </Body>
          {Object.entries(row.receipts || {}).map(([key, receipt]) => (
            <Body key={key}>
              {receipt.complete ? "Received" : "Pending receipt"}:{" "}
              {receipt.request.quantity} · {receipt.request.received_by}
              {receipt.request.note ? ` · ${receipt.request.note}` : ""}
            </Body>
          ))}
          <Row style={{ flexWrap: "wrap" }}>
            {canSource(row) && ["draft", "preparing"].includes(row.status) && (
              <Button
                title="Make ready / reserve"
                onPress={() => choose(row, "ready")}
              />
            )}
            {canSource(row) &&
              ["ready", "dispatching"].includes(row.status) && (
                <Button
                  title="Confirm dispatch"
                  onPress={() => choose(row, "dispatch")}
                />
              )}
            {canReceive(row) && row.status === "in_transit" && (
              <Button
                title={
                  row.receipt_pending
                    ? "Retry pending receipt"
                    : "Receive stock"
                }
                onPress={() => choose(row, "receive")}
              />
            )}
            {canSource(row) &&
              ["draft", "ready", "cancelling"].includes(row.status) && (
                <Button
                  title="Cancel transfer"
                  variant="ghost"
                  onPress={() => choose(row, "cancel")}
                />
              )}
          </Row>
        </Card>
      ))}
      {!!transfers.data?.total && (
        <Row style={{ flexWrap: "wrap" }}>
          <Button
            title="Previous transfer"
            variant="secondary"
            disabled={page === 1 || transfers.isFetching}
            onPress={() => setPage((value) => value - 1)}
          />
          <Body>Page {page}</Body>
          <Button
            title="Next transfer"
            variant="secondary"
            disabled={!transfers.data.has_more || transfers.isFetching}
            onPress={() => setPage((value) => value + 1)}
          />
        </Row>
      )}
      <Sheet
        visible={!!selected}
        onClose={() => {
          if (!busy && !pending) setSelected(null)
        }}
      >
        <H3>
          {selected?.number} ·{" "}
          {action === "ready"
            ? "Reserve stock"
            : action === "dispatch"
              ? "Confirm dispatch"
              : action === "cancel"
                ? "Cancel transfer"
                : "Receive stock"}
        </H3>
        <Body>
          {action === "ready"
            ? "Stock remains on hand but is reserved and cannot be used elsewhere."
            : action === "dispatch"
              ? "Confirm the stock has physically left. It will be deducted from the source and held in transit."
              : action === "cancel"
                ? "Release any reserved stock. Dispatched transfers cannot be cancelled."
                : `Confirm actual arrival at ${selected?.destination_warehouse}. ${outstanding} still outstanding.`}
        </Body>
        {action === "receive" && (
          <>
            <Field
              label="Quantity received now"
              value={quantity}
              editable={!pending}
              keyboardType="number-pad"
              onChangeText={setQuantity}
            />
            <Field
              label="Received by"
              value={person}
              editable={!pending}
              onChangeText={setPerson}
              maxLength={160}
            />
          </>
        )}
        {["receive", "cancel"].includes(action) && (
          <Field
            label={
              action === "cancel"
                ? "Reason for cancellation"
                : "Discrepancy / receipt note (required for partial receipt)"
            }
            value={note}
            editable={!pending}
            onChangeText={setNote}
            maxLength={500}
          />
        )}
        {pending && <Label>Receipt details locked for a safe retry.</Label>}
        <Button
          title={pending ? "Retry receipt" : "Confirm"}
          loading={busy}
          disabled={
            busy ||
            (action === "receive"
              ? !validReceipt
              : action === "cancel"
                ? note.trim().length < 3
                : false)
          }
          onPress={submit}
        />
        {!pending && (
          <Button
            title="Back"
            variant="ghost"
            disabled={busy}
            onPress={() => setSelected(null)}
          />
        )}
      </Sheet>
    </Card>
  )
}
