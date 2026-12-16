import { toolExamples, type RigTool, type ToolDetail } from "feature/rig/model/tool"
import { useState } from "react"
import { View, Pressable, useWindowDimensions } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import { useTheme } from "design/theme"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { isStaff, useAuth } from "state/auth"
import {
  Body,
  Button,
  Card,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Label,
  Loading,
  Row,
  Sheet,
  useToast,
} from "component/ui"
import { AllocatedEquipment } from "feature/rig/component/allocated-equipment"

type Item = RigTool
type Pickup = {
  id: string
  name: string
  sku: string
  quantity: number
  unit: string
  bin_code: string
  status: string
  collector?: string
}
type Content = {
  loans?: {
    id: string
    equipment_code: string
    equipment_name: string
    driller_name?: string
    status: string
    return_at?: string
  }[]
  products: {
    product_id: string
    name: string
    sku: string
    unit: string
    issued: number
    returned: number
    net: number
  }[]
  tools: Item[]
  pickup: Pickup[]
}
export function RigContents({
  id,
  warehouse,
  equipment,
  loans,
}: {
  id: string
  warehouse: string
  equipment: any[]
  loans: any[]
}) {
  const { user } = useAuth(),
    staff = isStaff(user),
    toast = useToast(),
    query = useQueryClient()
  const q = useApi<Content>(`/rig-accounts/${id}/contents`)
  const { colors } = useTheme()
  const desktop = useWindowDimensions().width >= 900
  const [expanded, setExpanded] = useState<string | null>(null)
  const [category, setCategory] = useState("")
  const [details, setDetails] = useState("")
  const [identifier, setIdentifier] = useState("")
  const [detailFields, setDetailFields] = useState<ToolDetail[]>([])
  const [mode, setMode] = useState<"allocate" | "tool" | null>(null)
  const [tool, setTool] = useState<Item | null>(null)
  const [name, setName] = useState(""),
    [quantity, setQuantity] = useState("1"),
    [unit, setUnit] = useState("ea"),
    [note, setNote] = useState("")
  const [search, setSearch] = useState(""),
    [selection, setSelection] = useState<{
      product_id: string
      bin_id: string
      name: string
      code: string
      available: number
    } | null>(null)
  const [clientRef, setClientRef] = useState("")
  const [action, setAction] = useState<{
      row: Pickup
      kind: "collect" | "cancel" | "reserve"
    } | null>(null),
    [collector, setCollector] = useState("")
  const [busy, setBusy] = useState(false),
    [review, setReview] = useState(false)
  const products = useApi<any[]>(
    mode === "allocate" && search.trim().length >= 2
      ? `/products?warehouse_id=${encodeURIComponent(warehouse)}&q=${encodeURIComponent(search.trim())}`
      : null,
  )
  const start = (next: "allocate" | "tool", existing: Item | null = null) => {
    setMode(next)
    setTool(existing)
    setName(existing?.name || "")
    setQuantity(String(existing?.quantity ?? 1))
    setUnit(existing?.unit || "ea")
    setNote("")
    setCategory(existing?.category || "")
    setDetails(existing?.details || "")
    setIdentifier(existing?.identifier || "")
    setDetailFields(existing?.detail_fields || [])
    setSelection(null)
    setSearch("")
    setReview(false)
    setClientRef(`rig-${Date.now()}-${Math.random().toString(36).slice(2)}`)
  }
  const save = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (action)
        await api(`/rig-accounts/${id}/pickup/${action.row.id}/${action.kind}`, {
          method: "POST",
          body: { collector, note, confirm: true },
        })
      else if (mode === "tool")
        await api(`/rig-accounts/${id}/contents${tool ? `/${tool.id}` : ""}`, {
          method: tool ? "PUT" : "POST",
          body: {
            name,
            category,
            details,
            identifier,
            detail_fields: detailFields,
            quantity: Number(quantity),
            unit,
            note,
            expected_version: tool?.version || 0,
          },
        })
      else
        await api(`/rig-accounts/${id}/pickup`, {
          method: "POST",
          body: {
            product_id: selection?.product_id,
            bin_id: selection?.bin_id,
            quantity: Number(quantity),
            note,
            client_ref: clientRef,
            confirm: true,
          },
        })
      await query.invalidateQueries()
      toast(
        action?.kind === "collect"
          ? "Collection recorded and stock updated"
          : mode === "allocate"
            ? "Stock reserved; awaiting pickup"
            : "Rig contents updated",
      )
      setMode(null)
      setAction(null)
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save", "error")
      void query.invalidateQueries()
    } finally {
      setBusy(false)
    }
  }
  const amount = Number(quantity)
  const invalid =
    busy ||
    !quantity.trim() ||
    !Number.isFinite(amount) ||
    amount < (mode === "tool" ? 0 : 0.000001) ||
    (mode === "tool"
      ? !name.trim() ||
        !unit.trim() ||
        note.trim().length < 3 ||
        detailFields.some((field) => !field.label.trim() || !field.value.trim())
      : !selection || amount > selection.available)
  return (
    <View style={{ gap: 12 }}>
      <H3>Rig contents & pickup</H3>
      {staff && (
        <Row style={{ flexWrap: "wrap" }}>
          <Button
            testID="rig-allocate-stock"
            title="Allocate stock for pickup"
            disabled={!warehouse}
            onPress={() => start("allocate")}
          />
          <Button
            testID="rig-add-tool"
            title="Add tool / contents"
            variant="secondary"
            onPress={() => start("tool")}
          />
        </Row>
      )}
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={q.error.message} onRetry={q.refetch} />
      ) : (
        <>
          <H3>Awaiting pickup</H3>
          {!q.data?.pickup.some((row) => !["collected", "cancelled"].includes(row.status)) && (
            <Body>No pending allocation.</Body>
          )}
          {q.data?.pickup
            .filter((row) => !["collected", "cancelled"].includes(row.status))
            .map((row) => (
              <Card key={row.id} style={{ gap: 6 }}>
                <Label>{row.status === "reserved" ? "Awaiting pickup" : row.status}</Label>
                <Body>
                  {row.name} · {row.sku}
                </Body>
                <Body>
                  {row.quantity} {row.unit} · {row.bin_code}
                </Body>
                {staff && (
                  <Row style={{ flexWrap: "wrap" }}>
                    {["reserved", "collecting"].includes(row.status) ? (
                      <Button
                        testID={`rig-pickup-${row.id}`}
                        title="Confirm collection"
                        onPress={() => {
                          setAction({ row, kind: "collect" })
                          setCollector("")
                          setNote("")
                        }}
                      />
                    ) : ["preparing", "reserving", "failed"].includes(row.status) ? (
                      <Button
                        title="Retry reservation"
                        onPress={() => {
                          setAction({ row, kind: "reserve" })
                          setNote("")
                        }}
                      />
                    ) : null}
                    <Button
                      title={
                        row.status === "cancelling" ? "Finish cancellation" : "Cancel allocation"
                      }
                      variant="ghost"
                      disabled={["collecting", "reserving"].includes(row.status)}
                      onPress={() => {
                        setAction({ row, kind: "cancel" })
                        setCollector("")
                        setNote("")
                      }}
                    />
                  </Row>
                )}
              </Card>
            ))}
          <H3>Recorded product balance</H3>
          <Body>
            Issued minus recorded returns, including collected allocations. This is not a physical
            stock count: materials used on site are not automatically deducted.
          </Body>
          {!q.data?.products.length && <Body>No product issues recorded.</Body>}
          {q.data?.products.map((product) => (
            <Card key={`${product.product_id}-${product.unit}`}>
              <Body>
                {product.name} · {product.sku}
              </Body>
              <Label>
                {product.net} {product.unit} net issued · {product.returned} returned
              </Label>
            </Card>
          ))}
          <H3>Rig tool list</H3>
          <Body>
            Record what this rig carries, including tools outside the product and equipment
            registers.
          </Body>
          {!q.data?.tools.length && <Body>No tools recorded.</Body>}
          {desktop && !!q.data?.tools.length && (
            <Row style={{ paddingVertical: 6 }}>
              <Label style={{ flex: 2 }}>Tool / category</Label>
              <Label style={{ width: 90 }}>Quantity</Label>
              <Label style={{ flex: 2 }}>Details</Label>
              <Label style={{ width: 64 }}>Action</Label>
            </Row>
          )}
          {q.data?.tools.map((item) => (
            <View
              key={item.id}
              style={{
                borderBottomWidth: 1,
                borderColor: colors.border,
                paddingVertical: 8,
                gap: 6,
              }}
            >
              <Row style={{ gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Details for ${item.name}`}
                  onPress={() => setExpanded(expanded === item.id ? null : item.id)}
                  style={{ flex: 2, minWidth: 0 }}
                >
                  <Body style={{ fontWeight: "700" }}>{item.name}</Body>
                  <Label>{item.category || "Uncategorized"}</Label>
                </Pressable>
                <Body style={{ width: desktop ? 90 : 65 }}>
                  {item.quantity} {item.unit}
                </Body>
                {desktop && (
                  <Body numberOfLines={2} style={{ flex: 2 }}>
                    {[
                      item.identifier,
                      item.details,
                      ...(item.detail_fields || []).map(
                        (field) => `${field.label}: ${field.value}`,
                      ),
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </Body>
                )}
                {staff && (
                  <Button
                    testID={`rig-tool-edit-${item.id}`}
                    title="Edit"
                    variant="ghost"
                    style={{ paddingHorizontal: 8, minWidth: 56 }}
                    onPress={() => start("tool", item)}
                  />
                )}
              </Row>
              {expanded === item.id && (
                <View style={{ gap: 4 }}>
                  {!!item.identifier && <Body>Identifier: {item.identifier}</Body>}
                  {!!item.details && <Body>{item.details}</Body>}
                  {item.detail_fields?.map((field, index) => (
                    <Body key={index}>
                      {field.label}: {field.value}
                    </Body>
                  ))}
                  {!item.details && !item.identifier && !item.detail_fields?.length && (
                    <Body>No additional details.</Body>
                  )}
                </View>
              )}
            </View>
          ))}
          <AllocatedEquipment assets={equipment} />
          <H3>Current equipment loans</H3>
          {(q.data?.loans || loans)
            .filter(
              (loan) =>
                !loan.return_at && ["out", "active", "overdue", "signed_out"].includes(loan.status),
            )
            .map((loan) => (
              <Card key={loan.id}>
                <Body>
                  {loan.equipment_code} · {loan.equipment_name}
                </Body>
                <Label>
                  {loan.driller_name} · {loan.status}
                </Label>
              </Card>
            ))}
          <H3>Pickup history</H3>
          {q.data?.pickup
            .filter((row) => ["collected", "cancelled"].includes(row.status))
            .map((row) => (
              <Body key={row.id}>
                {row.name} · {row.quantity} {row.unit} · {row.status}
                {row.collector ? ` · ${row.collector}` : ""}
              </Body>
            ))}
        </>
      )}
      <Sheet
        visible={!!mode}
        onClose={() => {
          if (!busy) setMode(null)
        }}
        testID="rig-content-editor"
      >
        <H3>
          {mode === "allocate"
            ? "Allocate stock · awaiting pickup"
            : tool
              ? "Edit rig contents"
              : "Add rig contents"}
        </H3>
        {review ? (
          <>
            <Body>
              {selection?.name} · {quantity} {unit}
            </Body>
            <Body>
              Source: {selection?.code}. Warehouse stock stays on hand until collection; the
              reserved amount cannot be taken by another request.
            </Body>
            <Button
              testID="rig-allocation-confirm"
              title="Confirm reservation"
              loading={busy}
              onPress={save}
            />
            <Button title="Back" variant="ghost" disabled={busy} onPress={() => setReview(false)} />
          </>
        ) : (
          <>
            {mode === "allocate" ? (
              <>
                <Field
                  testID="rig-product-search"
                  label="Find product"
                  placeholder="SKU or name (2+ characters)"
                  value={search}
                  onChangeText={setSearch}
                />
                {selection && (
                  <Label>
                    Selected: {selection.name} · {selection.code} · {selection.available} available
                  </Label>
                )}
                {products.isLoading ? (
                  <Loading />
                ) : products.isError ? (
                  <ErrorState message={products.error.message} onRetry={products.refetch} />
                ) : (
                  products.data?.slice(0, 8).flatMap((product) =>
                    (product.locations || [])
                      .filter(
                        (loc: any) =>
                          loc.warehouse_id === warehouse && (loc.available_qty ?? loc.qty) > 0,
                      )
                      .map((loc: any) => (
                        <Button
                          key={`${product.id}-${loc.bin_id}`}
                          testID={`rig-product-${product.id}-${loc.bin_id}`}
                          title={`${product.name} · ${loc.bin_code} · ${loc.available_qty ?? loc.qty} ${product.unit}`}
                          variant="secondary"
                          onPress={() => {
                            setSelection({
                              product_id: product.id,
                              bin_id: loc.bin_id,
                              name: product.name,
                              code: loc.bin_code,
                              available: loc.available_qty ?? loc.qty,
                            })
                            setUnit(product.unit || "ea")
                          }}
                        />
                      )),
                  )
                )}
              </>
            ) : (
              <Field
                testID="rig-tool-name"
                label="Tool / contents name"
                value={name}
                onChangeText={setName}
                maxLength={160}
              />
            )}
            <Field
              testID="rig-content-quantity"
              label="Quantity"
              value={quantity}
              onChangeText={setQuantity}
              keyboardType="decimal-pad"
            />
            {mode === "tool" && (
              <View style={{ gap: 8 }}>
                <Field
                  testID="rig-tool-category"
                  label="Category (customizable)"
                  value={category}
                  onChangeText={setCategory}
                  maxLength={80}
                />
                <ChipRow
                  testIDPrefix="rig-tool-category-choice"
                  value={category}
                  onChange={setCategory}
                  options={Object.keys(toolExamples).map((value) => ({ value, label: value }))}
                />
                {!!toolExamples[category] && (
                  <View style={{ gap: 4 }}>
                    <Label>Suggested names · choose or type your own</Label>
                    {toolExamples[category]
                      .filter((value) => !name || value.toLowerCase().includes(name.toLowerCase()))
                      .slice(0, 5)
                      .map((value) => (
                        <Button
                          key={value}
                          title={value}
                          variant="ghost"
                          onPress={() => setName(value)}
                        />
                      ))}
                  </View>
                )}
                <Field
                  testID="rig-tool-identifier"
                  label="Identifier / reference (optional)"
                  value={identifier}
                  onChangeText={setIdentifier}
                  maxLength={120}
                />
                <Field
                  testID="rig-tool-details"
                  label="Size, specification or condition (optional)"
                  value={details}
                  onChangeText={setDetails}
                  multiline
                  maxLength={1500}
                />
                {detailFields.map((field, index) => (
                  <Row key={index} style={{ gap: 6, flexWrap: "wrap" }}>
                    <View style={{ flex: 1, minWidth: 110 }}>
                      <Field
                        testID={`rig-tool-detail-label-${index}`}
                        label="Detail name"
                        value={field.label}
                        maxLength={60}
                        onChangeText={(label) =>
                          setDetailFields((current) =>
                            current.map((row, i) => (i === index ? { ...row, label } : row)),
                          )
                        }
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 110 }}>
                      <Field
                        testID={`rig-tool-detail-value-${index}`}
                        label="Value"
                        value={field.value}
                        maxLength={300}
                        onChangeText={(value) =>
                          setDetailFields((current) =>
                            current.map((row, i) => (i === index ? { ...row, value } : row)),
                          )
                        }
                      />
                    </View>
                    <Button
                      title="Remove"
                      variant="ghost"
                      onPress={() =>
                        setDetailFields((current) => current.filter((_, i) => i !== index))
                      }
                    />
                  </Row>
                ))}
                <Button
                  testID="rig-tool-add-detail"
                  title="Add custom detail"
                  variant="secondary"
                  disabled={detailFields.length >= 20}
                  onPress={() =>
                    setDetailFields((current) => [...current, { label: "", value: "" }])
                  }
                />
              </View>
            )}
            {mode === "tool" && (
              <Field
                testID="rig-tool-unit"
                label="Unit (ea, m, etc.)"
                value={unit}
                onChangeText={setUnit}
                maxLength={20}
              />
            )}
            <Field
              testID="rig-content-note"
              label={mode === "tool" ? "Reason / contents note" : "Allocation note (optional)"}
              value={note}
              onChangeText={setNote}
              maxLength={500}
            />
            <Button
              testID="rig-content-save"
              title={mode === "allocate" ? "Review reservation" : "Save contents"}
              disabled={invalid}
              loading={busy}
              onPress={() => (mode === "allocate" ? setReview(true) : void save())}
            />
          </>
        )}
        <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setMode(null)} />
      </Sheet>
      <Sheet
        visible={!!action}
        onClose={() => {
          if (!busy) setAction(null)
        }}
      >
        <H3>
          {action?.kind === "collect"
            ? "Confirm physical collection"
            : action?.kind === "cancel"
              ? "Cancel stock allocation"
              : "Retry reservation"}
        </H3>
        <Body>
          {action?.row.name} · {action?.row.quantity} {action?.row.unit} · {action?.row.bin_code}
        </Body>
        <Body>
          {action?.kind === "collect"
            ? "Confirm these goods have been collected. On-hand stock will be deducted once and the rig’s issue history updated."
            : action?.kind === "cancel"
              ? "The reservation will be released without deducting stock."
              : "Try reserving the original quantity again."}
        </Body>
        {action?.kind === "collect" && (
          <Field
            testID="rig-pickup-collector"
            label="Person collecting"
            value={collector}
            onChangeText={setCollector}
            maxLength={120}
          />
        )}
        <Field
          testID="rig-pickup-note"
          label="Confirmation note / reason"
          value={note}
          onChangeText={setNote}
          maxLength={500}
        />
        <Button
          testID="rig-pickup-confirm"
          title="Confirm"
          loading={busy}
          disabled={note.trim().length < 3 || (action?.kind === "collect" && !collector.trim())}
          onPress={save}
        />
        <Button title="Back" variant="ghost" disabled={busy} onPress={() => setAction(null)} />
      </Sheet>
    </View>
  )
}
