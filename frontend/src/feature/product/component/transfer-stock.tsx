import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Body, Button, Card, ChipRow, Field, H3, Label, Sheet, useToast } from "component/ui"
import { api, uid } from "lib/api"
import { useApi } from "lib/hook"
import { isRegionalManager, useAuth } from "state/auth"
import { BinSelector, type BinOption } from "feature/warehouse/component/bin-selector"
import type { ProductRecord } from "feature/product/model/type"
import { spacing } from "design/theme"

type Transfer = {
  source_warehouse: string
  source_bin: string
  destination_warehouse: string
  destination_bin: string
  quantity: number
  expected_quantity: number
  reason: string
  client_ref: string
}
export function TransferStock({
  product,
  warehouse,
  selectedBin,
}: {
  product: ProductRecord
  warehouse: string
  selectedBin: string
}) {
  const { user } = useAuth()
  const query = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [sourceId, setSourceId] = useState("")
  const [destinationWarehouse, setDestinationWarehouse] = useState(warehouse)
  const [destination, setDestination] = useState<string[]>([])
  const [quantity, setQuantity] = useState("")
  const [reason, setReason] = useState("")
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Transfer | null>(null)
  const locations = product.locations.filter(
    (location) =>
      location.qty > 0 &&
      (!isRegionalManager(user) || location.warehouse_id === user?.warehouse_id),
  )
  const source = locations.find((location) => location.bin_id === sourceId)
  const bins = useApi<BinOption[]>(open ? `/bins?warehouse_id=${destinationWarehouse}` : null)
  const target = bins.data?.find((bin) => bin.id === destination[0])
  const valid =
    !!source &&
    !!target &&
    Number(quantity) > 0 &&
    Number(quantity) <= source.qty &&
    reason.trim().length >= 3 &&
    !(sourceId === destination[0] && source.warehouse_id === destinationWarehouse)
  const start = () => {
    const initial =
      locations.find((location) => location.bin_id === selectedBin) ||
      locations.find((location) => location.warehouse_id === warehouse) ||
      locations[0]
    setSourceId(initial?.bin_id || "")
    setDestinationWarehouse(initial?.warehouse_id || warehouse)
    setDestination([])
    setQuantity("")
    setReason("")
    setReview(false)
    setOpen(true)
  }
  const submit = async () => {
    if (busy || (!pending && !valid)) return
    const body = pending || {
      source_warehouse: source!.warehouse_id!,
      source_bin: sourceId,
      destination_warehouse: destinationWarehouse,
      destination_bin: destination[0],
      quantity: Number(quantity),
      expected_quantity: source!.qty,
      reason: reason.trim(),
      client_ref: uid(),
    }
    setBusy(true)
    setPending(body)
    try {
      await api(`/products/${product.id}/transfer`, { method: "POST", body })
      setPending(null)
      setOpen(false)
      setReview(false)
      await query.invalidateQueries()
      toast("Stock transferred · both locations and history updated")
    } catch (error: any) {
      if (error.status && error.status < 500) {
        setPending(null)
        setReview(false)
        await query.invalidateQueries()
      }
      toast(
        error.message || "Transfer could not be confirmed. Retry with the same details.",
        "error",
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Card style={{ gap: spacing.sm }}>
        <H3>Transfer stock</H3>
        <Body>
          Move stock to another bin or warehouse without changing the product’s total quantity.
        </Body>
        <Button
          testID="stock-transfer-open"
          title="Transfer stock"
          icon="swap-horizontal"
          disabled={!locations.length}
          onPress={start}
        />
      </Card>
      <Sheet
        visible={open}
        onClose={() => {
          if (!busy && !pending) setOpen(false)
        }}
        testID="stock-transfer-sheet"
      >
        <H3>{review ? "Confirm stock transfer" : "Transfer stock"}</H3>
        <Body>
          {product.name} · {product.sku}
        </Body>
        {review ? (
          <>
            <Label>From</Label>
            <Body>
              {source?.warehouse_id} · {source?.bin_code}
            </Body>
            <Label>To</Label>
            <Body>
              {destinationWarehouse} · {target?.code}
            </Body>
            <Body>
              {quantity} {product.unit} · {reason}
            </Body>
            <Body>
              This posts the transfer immediately. Warehouse transfers do not have an in-transit
              stage.
            </Body>
            {pending && !busy && (
              <Body>
                The result is unconfirmed. Retry the same transfer; it will not be posted twice.
              </Body>
            )}
            <Button
              testID="stock-transfer-confirm"
              title={pending ? "Retry transfer" : "Confirm transfer"}
              onPress={submit}
              loading={busy}
              disabled={busy}
            />
            {!pending && <Button title="Back" variant="ghost" onPress={() => setReview(false)} />}
          </>
        ) : (
          <>
            <Label>Source location</Label>
            <ChipRow
              testIDPrefix="transfer-source"
              value={sourceId}
              onChange={(value) => {
                setSourceId(value)
                setDestination([])
              }}
              options={locations.map((location) => ({
                value: location.bin_id,
                label: `${location.warehouse_id} · ${location.bin_code} · ${location.qty} ${product.unit}`,
              }))}
            />
            <Body>
              Recorded stock in selected bin: {source?.qty || 0} {product.unit}
            </Body>
            <Label>Destination warehouse</Label>
            <ChipRow
              testIDPrefix="transfer-warehouse"
              value={destinationWarehouse}
              onChange={(value) => {
                setDestinationWarehouse(value)
                setDestination([])
              }}
              options={(isRegionalManager(user)
                ? [user?.warehouse_id || warehouse]
                : ["QLD", "NSW"]
              ).map((value) => ({ value, label: value }))}
            />
            <BinSelector
              testID="transfer-destination"
              bins={(bins.data || []).filter(
                (bin) => !(bin.id === sourceId && source?.warehouse_id === destinationWarehouse),
              )}
              selected={destination}
              onChange={setDestination}
              loading={bins.isLoading}
              error={bins.error}
              onRetry={bins.refetch}
            />
            <Field
              testID="transfer-quantity"
              label="Quantity to move"
              value={quantity}
              keyboardType="number-pad"
              onChangeText={(value) => setQuantity(value.replace(/\D/g, ""))}
            />
            <Field
              testID="transfer-reason"
              label="Reason for transfer"
              value={reason}
              onChangeText={setReason}
              maxLength={500}
            />
            <Button
              testID="stock-transfer-review"
              title="Review transfer"
              disabled={!valid}
              onPress={() => setReview(true)}
            />
          </>
        )}
        {!pending && (
          <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
        )}
      </Sheet>
    </>
  )
}
