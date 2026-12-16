import { ArchiveEmptyAllocation, type EmptyAllocation } from "feature/product/component/archive-empty-allocation"
import { warehouseIds, warehouseLabel } from "config/warehouse"
import { DateField } from "component/date-field"
import { PresetField } from "feature/preset/component/preset-field"
import { ConsignmentScanner } from "feature/order/component/consignment-scanner"
import { WarehouseTransferList } from "feature/product/component/warehouse-transfer"
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  Body,
  Button,
  Card,
  ChipRow,
  Field,
  H3,
  Label,
  Sheet,
  useToast,
} from "component/ui"
import { api, uid } from "lib/api"
import { useApi } from "lib/hook"
import { isRegionalManager, useAuth } from "state/auth"
import {
  BinSelector,
  type BinOption,
} from "feature/warehouse/component/bin-selector"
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
  const [emptyAllocation,setEmptyAllocation]=useState<EmptyAllocation|null>(null)
  const [open, setOpen] = useState(false)
  const [sourceId, setSourceId] = useState("")
  const [destinationWarehouse, setDestinationWarehouse] = useState(warehouse)
  const [destination, setDestination] = useState<string[]>([])
  const [quantity, setQuantity] = useState("")
  const [reason, setReason] = useState("")
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Transfer | null>(null)
  const [scanning, setScanning] = useState(false)
  const [method, setMethod] = useState("delivery")
  const [person, setPerson] = useState("")
  const [vehicle, setVehicle] = useState("")
  const [freight, setFreight] = useState("")
  const [consignment, setConsignment] = useState("")
  const [rig, setRig] = useState("")
  const [dispatchDate, setDispatchDate] = useState("")
  const [arrival, setArrival] = useState("")
  const [transportPending, setTransportPending] = useState<Record<
    string,
    unknown
  > | null>(null)
  const rigs = useApi<{ id: string; number: string }[]>(open ? "/rigs" : null)
  const locations = product.locations.filter(
    (location) =>
      location.qty > 0 &&
      (!isRegionalManager(user) ||
        location.warehouse_id === user?.warehouse_id),
  )
  const source = locations.find((location) => location.bin_id === sourceId)
  const bins = useApi<BinOption[]>(
    open
      ? `/stock-transfer/destination-bin?warehouse_id=${destinationWarehouse}`
      : null,
  )
  const target = bins.data?.find((bin) => bin.id === destination[0])
  const crossWarehouse =
    !!source && source.warehouse_id !== destinationWarehouse
  const transportValid =
    !!person.trim() &&
    /^\d{4}-\d{2}-\d{2}$/.test(dispatchDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(arrival) &&
    arrival >= dispatchDate &&
    (method === "delivery"
      ? !!vehicle.trim()
      : method === "freight"
        ? !!freight.trim() && !!consignment.trim()
        : !!rig)
  const valid =
    !!source &&
    !!target &&
    Number(quantity) > 0 &&
    Number(quantity) <= (source.available_qty ?? source.qty) &&
    (!crossWarehouse || transportValid) &&
    reason.trim().length >= 3 &&
    !(
      sourceId === destination[0] &&
      source.warehouse_id === destinationWarehouse
    )
  const start = () => {
    const initial =
      locations.find((location) => location.bin_id === selectedBin) ||
      locations.find((location) => location.warehouse_id === warehouse) ||
      locations[0]
    setScanning(false)
    setMethod("delivery")
    setPerson(user?.name || "")
    setVehicle("")
    setFreight("")
    setConsignment("")
    setRig("")
    setDispatchDate(new Date().toLocaleDateString("en-CA"))
    setArrival("")
    setSourceId(initial?.bin_id || "")
    setDestinationWarehouse(initial?.warehouse_id || warehouse)
    setDestination([])
    setQuantity("")
    setReason("")
    setReview(false)
    setOpen(true)
  }
  const submit = async () => {
    if (busy || (!pending && !transportPending && !valid)) return
    const body = pending || {
      source_warehouse: source?.warehouse_id || "",
      source_bin: sourceId,
      destination_warehouse: destinationWarehouse,
      destination_bin: destination[0],
      quantity: Number(quantity),
      expected_quantity: source?.qty || 0,
      reason: reason.trim(),
      client_ref: uid(),
    }
    setBusy(true)
    if (!crossWarehouse) setPending(body)
    try {
      if (crossWarehouse) {
        const draft = transportPending || {
          product_id: product.id,
          source_warehouse: body.source_warehouse,
          source_bin: body.source_bin,
          destination_warehouse: body.destination_warehouse,
          destination_bin: body.destination_bin,
          quantity: body.quantity,
          reason: body.reason,
          client_ref: body.client_ref,
          method,
          person: person.trim(),
          vehicle_registration: method === "delivery" ? vehicle.trim() : "",
          freight_company: method === "freight" ? freight.trim() : "",
          consignment_number: method === "freight" ? consignment.trim() : "",
          rig_id: method === "rig_pickup" ? rig : "",
          dispatch_date: dispatchDate,
          expected_arrival: arrival,
        }
        setTransportPending(draft)
        await api("/stock-transfer", { method: "POST", body: draft })
      } else {
        const result = await api<{empty_source_allocation?:EmptyAllocation|null}>(`/products/${product.id}/transfer`, { method: "POST", body })
        setEmptyAllocation(result.empty_source_allocation || null)
      }
      setTransportPending(null)
      setPending(null)
      setOpen(false)
      setReview(false)
      await query.invalidateQueries()
      toast(
        crossWarehouse
          ? "Transfer draft saved · make ready to reserve stock"
          : "Stock transferred · both locations and history updated",
      )
    } catch (error: any) {
      if (error.status && error.status < 500) {
        setPending(null)
        setTransportPending(null)
        setReview(false)
        await query.invalidateQueries()
      }
      toast(
        error.message ||
          "Transfer could not be confirmed. Retry with the same details.",
        "error",
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {emptyAllocation && <ArchiveEmptyAllocation key={`${emptyAllocation.bin_id}:${emptyAllocation.warehouse_id}`} allocation={emptyAllocation} onClose={()=>setEmptyAllocation(null)}/>}
      <Card style={{ gap: spacing.sm }}>
        <H3>Transfer stock</H3>
        <Body>
          Move stock to another bin or warehouse without changing the product’s
          total quantity.
        </Body>
        <Button
          testID="stock-transfer-open"
          title="Transfer stock"
          icon="swap-horizontal"
          disabled={!locations.length}
          onPress={start}
        />
      </Card>
      <WarehouseTransferList productId={product.id} />
      <Sheet visible={scanning} onClose={() => setScanning(false)}>
        <ConsignmentScanner
          initial={consignment}
          onUse={(value) => {
            setConsignment(value)
            setScanning(false)
          }}
          onCancel={() => setScanning(false)}
        />
      </Sheet>
      <Sheet
        visible={open && !scanning}
        onClose={() => {
          if (!busy && !pending && !transportPending) setOpen(false)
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
              {crossWarehouse
                ? `${method === "rig_pickup" ? "Pickup by rig" : method === "freight" ? "Freight" : "SIS delivery"} · ${person} · ${dispatchDate} → ${arrival}. This creates a draft. Make ready reserves stock; dispatch deducts it; receipt adds the actual arrival quantity.`
                : "This bin-to-bin move posts immediately."}
            </Body>
            {(pending || transportPending) && !busy && (
              <Body>
                The result is unconfirmed. Retry the same transfer; it will not
                be posted twice.
              </Body>
            )}
            <Button
              testID="stock-transfer-confirm"
              title={
                pending || transportPending
                  ? "Retry transfer"
                  : crossWarehouse
                    ? "Create transfer draft"
                    : "Confirm transfer"
              }
              onPress={submit}
              loading={busy}
              disabled={busy}
            />
            {!pending && !transportPending && (
              <Button
                title="Back"
                variant="ghost"
                onPress={() => setReview(false)}
              />
            )}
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
                label: `${location.warehouse_id} · ${location.bin_code} · ${location.available_qty ?? location.qty} available / ${location.qty} on hand ${product.unit}`,
              }))}
            />
            <Body>
              Available stock in selected bin:{" "}
              {source?.available_qty ?? source?.qty ?? 0} {product.unit}
            </Body>
            <Label>Destination warehouse</Label>
            <ChipRow
              testIDPrefix="transfer-warehouse"
              value={destinationWarehouse}
              onChange={(value) => {
                setDestinationWarehouse(value)
                setDestination([])
              }}
              options={warehouseIds.map((value) => ({ value, label: warehouseLabel(value) }))}
            />
            <BinSelector
              testID="transfer-destination"
              bins={(bins.data || []).filter(
                (bin) =>
                  !(
                    bin.id === sourceId &&
                    source?.warehouse_id === destinationWarehouse
                  ),
              )}
              selected={destination}
              onChange={setDestination}
              loading={bins.isLoading}
              error={bins.error}
              onRetry={bins.refetch}
            />
            {crossWarehouse && (
              <>
                <Label>Transfer method</Label>
                <ChipRow
                  testIDPrefix="transfer-method"
                  value={method}
                  onChange={setMethod}
                  options={[
                    { value: "delivery", label: "SIS delivery" },
                    { value: "freight", label: "Freight" },
                    { value: "rig_pickup", label: "Pickup by rig" },
                  ]}
                />
                {method === "rig_pickup" && (
                  <>
                    <Label>Rig transporting the stock</Label>
                    <ChipRow
                      testIDPrefix="transfer-rig"
                      value={rig}
                      onChange={setRig}
                      options={(rigs.data || []).map((value) => ({
                        value: value.id,
                        label: value.number,
                      }))}
                    />
                    <Body>
                      The rig is transporting stock to the destination
                      warehouse, not taking it for use.
                    </Body>
                  </>
                )}
                <Field
                  label={
                    method === "freight"
                      ? "Freight contact / collecting person"
                      : method === "rig_pickup"
                        ? "Person collecting"
                        : "Delivery driver"
                  }
                  value={person}
                  onChangeText={setPerson}
                  maxLength={160}
                />
                {method === "delivery" && (
                  <Field
                    label="Vehicle registration"
                    value={vehicle}
                    onChangeText={setVehicle}
                    maxLength={80}
                  />
                )}
                {method === "freight" && (
                  <>
                    <PresetField testID="transfer-freight-input" kind="freight"
                      label="Freight company"
                      value={freight}
                      onChangeText={setFreight}
                      maxLength={160}
                    />
                    <Field
                      label="Consignment number"
                      value={consignment}
                      onChangeText={setConsignment}
                      maxLength={160}
                    />
                    <Button
                      title="Scan consignment barcode / QR"
                      variant="secondary"
                      icon="barcode-scan"
                      onPress={() => setScanning(true)}
                    />
                  </>
                )}
                <DateField
                  label="Planned dispatch / collection date (YYYY-MM-DD)"
                  value={dispatchDate}
                  onChangeText={setDispatchDate}
                  maxLength={10}
                />
                <DateField
                  label="Expected arrival (YYYY-MM-DD)"
                  value={arrival}
                  onChangeText={setArrival}
                  maxLength={10}
                />
              </>
            )}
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
        {!pending && !transportPending && (
          <Button
            title="Cancel"
            variant="ghost"
            disabled={busy}
            onPress={() => setOpen(false)}
          />
        )}
      </Sheet>
    </>
  )
}
