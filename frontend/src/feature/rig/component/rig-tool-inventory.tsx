import { ToolCorrection } from "./tool-correction"
import { CompactHistory } from "component/compact-history"
import { ToolListEditor } from "feature/rig/component/tool-list-editor"
import { SortControl } from "component/table/sort-control"
import { RecordTable } from "feature/equipment/component/record-table"
import { sortRows, Sort } from "component/table/sort"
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
  IconButton,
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

type Location = {
  source?: "warehouse" | "existing"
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
  kind?: "tool" | "equipment"
  category?: string
  aliases?: string[]
  note?: string
  suggested_quantity?: number | null
  quantity_recorded?: boolean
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
    before?: number
    after?: number
    quantity?: number
    delta: number
    bin_code: string
    user_name: string
    note: string
  }[]
}
export function RigToolInventory({ id }: { id: string }) {
  const q = useApi<Summary>(`/rig-accounts/${id}/tools`)
  const { user } = useAuth(),
    staff = isStaff(user),
    desktop = useWindowDimensions().width >= 900
  const query = useQueryClient(),
    toast = useToast()
  const [search, setSearch] = useState(""),
    [browse, setBrowse] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [pickerSearch, setPickerSearch] = useState("")
  const [pickerSource, setPickerSource] = useState<"existing" | "allocate">("existing")
  const [action, setAction] = useState<{
    item: Tool
    kind: "allocate" | "return" | "existing"
    ref: string
  } | null>(null)
  const [origin, setOrigin] = useState<Location | null>(null)
  const [bin, setBin] = useState(""),
    [binSearch, setBinSearch] = useState("")
  const [sort, setSort] = useState<Sort>({ key: "name", direction: "asc" })
  const [quantity, setQuantity] = useState("1"),
    [note, setNote] = useState("")
  const [review, setReview] = useState(false),
    [busy, setBusy] = useState(false)
  const needsBin = action?.kind === "return" && origin?.source === "existing"
  const bins = useApi<{ id: string; code: string }[]>(
    needsBin && q.data?.warehouse_id
      ? `/bins?warehouse_id=${encodeURIComponent(q.data.warehouse_id)}`
      : null,
  )
  const start = (item: Tool, kind: "allocate" | "return" | "existing") => {
    setAction({ item, kind, ref: randomUUID() })
    const choices = item.locations.filter(
      (row) =>
        row.active && (kind === "allocate" ? row.available_quantity > 0 : row.rig_quantity > 0),
    )
    const initial = kind !== "existing" && choices.length === 1 ? choices[0] : null
    setSelecting(false)
    setOrigin(initial)
    setBin(initial?.bin_id || "")
    setBinSearch("")
    setQuantity(String(kind === "existing" ? item.suggested_quantity || 1 : 1))
    setNote("")
    setReview(false)
  }
  const locations =
    action?.item.locations.filter(
      (row) =>
        row.active &&
        (action.kind === "allocate" ? row.available_quantity > 0 : row.rig_quantity > 0),
    ) || []
  const maximum =
    action?.kind === "existing"
      ? 1e9
      : origin
        ? action?.kind === "allocate"
          ? origin.available_quantity
          : origin.rig_quantity
        : 0
  const valid =
    Number.isFinite(Number(quantity)) &&
    Number(quantity) > 0 &&
    Number(quantity) <= maximum &&
    note.trim().length >= 3 &&
    (action?.kind === "existing" || !!origin) &&
    (!needsBin || !!bin)
  const save = async () => {
    if (!action || !valid || busy) return
    setBusy(true)
    try {
      await api(`/rig-accounts/${id}/tools/movement`, {
        method: "POST",
        body: {
          tool_id: action.item.tool_id,
          bin_id: action.kind === "existing" ? "" : bin,
          source: action.kind === "existing" ? "existing" : origin?.source || "warehouse",
          quantity: Number(quantity),
          note: note.trim(),
          action: action.kind === "existing" ? "allocate" : action.kind,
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
      (browse || item.rig_quantity > 0) &&
      `${item.name} ${item.code} ${item.category || ""} ${(item.aliases || []).join(" ")}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  )
  const matches = (q.data?.items || []).filter((item) =>
    `${item.name} ${item.code} ${item.category || ""} ${(item.aliases || []).join(" ")}`
      .toLowerCase()
      .includes(pickerSearch.trim().toLowerCase()),
  )
  const close = () => {
    if (!busy) {
      setSelecting(false)
      setAction(null)
    }
  }
  return (
    <View style={{ gap: 16 }}>
      <H3>{browse?"Warehouse tool catalogue":"Tools with this rig"}</H3>
      {staff && (
        <Card style={{ gap: 8, flexDirection: desktop ? "row" : "column", alignItems: desktop ? "center" : "stretch" }}>
          <View style={{ flexGrow: 1, flexShrink: 1, gap: 3 }}>
            <H3>Already on the rig</H3>
            <Body>Enter only unrecorded quantities. Choose From warehouse to transfer stock instead.</Body>
          </View>
          <Row style={{ flexWrap: "wrap", gap: 8 }}>
        <Button compact variant="secondary"
          testID="rig-tool-add"
          title="Add one item"
          icon="plus"
          disabled={!q.data?.warehouse_id}
          onPress={() => {
            setPickerSearch("")
            setPickerSource("existing")
            setAction(null)
            setSelecting(true)
          }}
        />
            <ToolListEditor key={id} rigId={id} tools={q.data?.items || []} />
          </Row>
        </Card>
      )}
      <Field
        label={browse?"Search whole catalogue":"Find tool on this rig"}
        value={search}
        onChangeText={setSearch}
        testID="rig-tool-search"
      />
      <Button
        title={browse ? "Show this rig’s tools" : "Browse whole catalogue"}
        variant="secondary"
        onPress={() => setBrowse(!browse)}
      />
      {!items.length&&<Body>{browse?"No matching tools in the catalogue.":"No matching tools with this rig."}</Body>}
      <SortControl
        prefix="rig-tool"
        value={sort}
        onChange={setSort}
        options={[{value:"created_at",label:"Recently added"},
          { value: "name", label: "Name" },
          { value: "available_quantity", label: "Available" },
          { value: "rig_quantity", label: "With this rig" },
          { value: "total_quantity", label: "Total recorded" },
        ]}
      />
      {desktop ? (
        <RecordTable<Tool>
          label="Rig tool inventory"
          rows={sortRows(items, sort, (item, key) => item[key as keyof Tool] as string | number)}
          rowKey={(item) => item.tool_id}
          sort={sort}
          onSort={setSort}
          maxHeight={560}
          columns={[
            {
              label: "Item",
              sortKey: "name",
              width: 260,
              render: (item) => (
                <View>
                  <Body style={{ fontSize: 13, fontWeight: "700" }}>{item.name}</Body>
                  <Body style={{ fontSize: 11 }}>
                    {item.code} · {item.category || "Tool"}
                  </Body>
                </View>
              ),
            },
            {
              label: "Warehouse / available",
              sortKey: "available_quantity",
              width: 155,
              render: (item) => (
                <Body style={{ fontSize: 13 }}>
                  {item.quantity_recorded === false
                    ? "—"
                    : `${item.warehouse_quantity} / ${item.available_quantity}`}
                </Body>
              ),
            },
            {
              label: "With this rig",
              sortKey: "rig_quantity",
              width: 110,
              render: (item) => (
                <Body style={{ fontSize: 13, fontWeight: "800" }}>
                  {item.rig_quantity} {item.unit}
                </Body>
              ),
            },
            {
              label: "Total recorded",
              sortKey: "total_quantity",
              width: 110,
              render: (item) => (
                <Body style={{ fontSize: 13 }}>
                  {item.quantity_recorded === false ? "—" : item.total_quantity}
                </Body>
              ),
            },
            ...(staff
              ? [
                  {
                    label: "Action",
                    width: 198,
                    render: (item: Tool) => (
                      <Row style={{ gap: 2, flexWrap: "wrap" }}>
                        <IconButton
                          icon="plus-circle-outline" label="Add quantity"
                          testID={`tool-existing-${item.tool_id}`}
                          compact
                          onPress={() => start(item, "existing")}
                        />
                        <IconButton
                          icon="truck-delivery-outline" label="Allocate"
                          compact
                          disabled={item.available_quantity <= 0}
                          onPress={() => start(item, "allocate")}
                        />
                        <ToolCorrection compact id={id} item={item} />
                        <IconButton
                          icon="warehouse" label="Return"
                          compact
                          disabled={item.rig_quantity <= 0}
                          onPress={() => start(item, "return")}
                        />
                      </Row>
                    ),
                  },
                ]
              : []),
          ]}
        />
      ) : null}
      {!desktop &&
        sortRows(items, sort, (item, key) => item[key as keyof Tool] as string | number).map(
          (item) => (
            <Card key={item.tool_id} style={{ padding: 12, gap: 6 }}>
              <View
                style={{
                  flexDirection: desktop ? "row" : "column",
                  gap: 12,
                  alignItems: desktop ? "center" : undefined,
                }}
              >
                <View style={{ flex: desktop ? 2 : undefined }}>
                  <H3 style={{ fontSize: 16 }}>{item.name}</H3>
                  <Body>
                    {item.code} · {item.unit}
                  </Body>
                  <Label>
                    {item.kind === "equipment" ? "Equipment type" : "Tool"}
                    {item.category ? ` · ${item.category}` : ""}
                  </Label>
                </View>
                <Body style={{ flex: desktop ? 1 : undefined }}>
                  {!desktop && "Warehouse / available: "}
                  {item.quantity_recorded === false
                    ? "—"
                    : `${item.warehouse_quantity} / ${item.available_quantity}`}
                </Body>
                <Body style={{ flex: desktop ? 1 : undefined, fontWeight: "800" }}>
                  {!desktop && "With this rig: "}
                  {item.rig_quantity} {item.unit}
                </Body>
                <Body style={{ flex: desktop ? 1 : undefined }}>
                  {!desktop && "Total recorded: "}
                  {item.quantity_recorded === false ? "—" : item.total_quantity}
                </Body>
                {staff && (
                  <View style={{ flex: desktop ? 2 : undefined, gap: 8 }}>
                    <Button
                      title="Add quantity"
                      testID={`tool-existing-${item.tool_id}`}
                      variant="secondary"
                      onPress={() => start(item, "existing")}
                    />
                    <Row style={{ flexWrap: "wrap" }}>
                      <Button
                        title="Allocate"
                        variant="ghost"
                        disabled={item.available_quantity <= 0}
                        onPress={() => start(item, "allocate")}
                      />
                      <ToolCorrection id={id} item={item} />
                      <Button
                        title="Return"
                        variant="ghost"
                        disabled={item.rig_quantity <= 0}
                        onPress={() => start(item, "return")}
                      />
                    </Row>
                  </View>
                )}
              </View>
            </Card>
          ),
        )}
      {!items.length && (
        <Body>
          No recorded tool holdings found. Browse the catalogue to assign a tool or equipment type
          with its actual quantity.
        </Body>
      )}
      <CompactHistory title="movement history" count={q.data?.history.length || 0}>
        {q.data?.history.map((event) => (
          <Card key={event.id} style={{ padding: 8, gap: 2 }}>
            <Body style={{ fontSize: 12 }}>
              {event.type === "rig_tool_correction"
                ? "Quantity corrected"
                : event.type === "rig_tool_existing"
                  ? "Recorded with rig"
                  : event.type === "rig_tool_allocate"
                    ? "Allocated"
                    : "Returned"}{" "}
              · {event.tool_name} ·{" "}
              {event.type === "rig_tool_correction"
                ? `${event.before} → ${event.after}`
                : (event.quantity ?? Math.abs(event.delta))}{" "}
              · {event.bin_code}
            </Body>
            <Body style={{ fontSize: 11 }}>
              {fmtDate(event.at)} · {event.user_name} · {event.note}
            </Body>
          </Card>
        ))}
      </CompactHistory>
      {!q.data?.history.length && <Body>No tool movements recorded.</Body>}
      <Sheet
        visible={selecting || !!action}
        onClose={close}
        header={
          <Row>
            <H3>
              {selecting
                ? "Add tool to rig"
                : action?.kind === "existing"
                  ? "Add tool quantity"
                  : action?.kind === "return"
                    ? "Return tool"
                    : "Allocate tool"}
            </H3>
            <Button title="Close" variant="ghost" disabled={busy} onPress={close} />
          </Row>
        }
      >
        {selecting ? (
          <View style={{ gap: 12 }}>
            <ChipRow
              testIDPrefix="rig-tool-add-source"
              value={pickerSource}
              onChange={(value) => setPickerSource(value === "allocate" ? "allocate" : "existing")}
              options={[
                { value: "existing", label: "Already with rig" },
                { value: "allocate", label: "From warehouse" },
              ]}
            />
            <Body>
              {pickerSource === "existing"
                ? "Add a quantity already carried by this rig. Warehouse inventory stays unchanged."
                : "Allocate from recorded warehouse inventory. The quantity moves to this rig when confirmed."}
            </Body>
            <Field
              testID="rig-tool-add-search"
              label="Choose tool or equipment type"
              placeholder="Search name, code or category"
              value={pickerSearch}
              onChangeText={setPickerSearch}
            />
            <Label>
              {Math.min(matches.length, 20)} of {matches.length} matching entries shown
            </Label>
            {matches.slice(0, 20).map((item) => (
              <Button
                key={item.tool_id}
                testID={`rig-tool-add-select-${item.tool_id}`}
                title={`${item.name} · ${item.code}${pickerSource === "allocate" ? ` · ${item.available_quantity} ${item.unit} available` : ` · With rig: ${item.rig_quantity || 0} ${item.unit}`}`}
                variant="secondary"
                disabled={pickerSource === "allocate" && item.available_quantity <= 0}
                onPress={() => start(item, pickerSource)}
              />
            ))}
            {!matches.length && (
              <Body>
                No catalogue match. Try another name or add the definition in the main Tool module.
              </Body>
            )}
            {matches.length > 20 && (
              <Body>
                Refine the search to find another entry. Search includes the whole catalogue.
              </Body>
            )}
          </View>
        ) : action ? (
          <View style={{ gap: 16 }}>
            <H3>{action.item.name}</H3>
            <Body>
              {action.item.code} · {action.item.unit}
            </Body>
            <Label>
              Currently with this rig: {action.item.rig_quantity} {action.item.unit}
              {action.kind === "existing" && Number(quantity) > 0 &&
                ` · After adding: ${(action.item.rig_quantity || 0) + Number(quantity)} ${action.item.unit}`}
            </Label>
            {!!action.item.note && <Body>{action.item.note}</Body>}
            <Body>
              {action.kind === "existing"
                ? "Confirm the actual quantity already with this rig. Exclude quantities already recorded here. Warehouse inventory will not be deducted."
                : action.kind === "return"
                  ? "Choose the original balance. Items previously recorded with the rig need a warehouse return bin."
                  : "Confirm physical handover from the warehouse. Warehouse inventory decreases immediately."}
            </Body>
            {action.item.kind === "equipment" && !action.item.note && (
              <Body>
                This records equipment type quantities. Individually identified assets, serial
                numbers and loans remain in Equipment.
              </Body>
            )}
            {!review ? (
              <>
                {action.kind !== "existing" && (
                  <>
                    <Label>Choose recorded balance / source</Label>
                    {locations.map((location, index) => (
                      <Button
                        key={`${location.source || "warehouse"}-${location.bin_id}`}
                        testID={`tool-source-${index}`}
                        title={`${origin === location ? "✓ " : ""}${location.bin_code} · ${action.kind === "allocate" ? location.available_quantity : location.rig_quantity} ${action.item.unit}`}
                        variant="secondary"
                        onPress={() => {
                          setOrigin(location)
                          setBin(location.bin_id)
                        }}
                      />
                    ))}
                  </>
                )}
                {needsBin && (
                  <>
                    <Field label="Find return bin" value={binSearch} onChangeText={setBinSearch} />
                    {bins.isError && (
                      <ErrorState message={bins.error.message} onRetry={bins.refetch} />
                    )}
                    {bins.data
                      ?.filter((row) => row.code.toLowerCase().includes(binSearch.toLowerCase()))
                      .slice(0, 8)
                      .map((row) => (
                        <Button
                          key={row.id}
                          title={`${bin === row.id ? "✓ " : ""}${row.code}`}
                          variant="secondary"
                          onPress={() => setBin(row.id)}
                        />
                      ))}
                  </>
                )}
                {!!action.item.suggested_quantity && action.kind === "existing" && (
                  <Body>
                    Packing-list suggestion: {action.item.suggested_quantity} {action.item.unit}.
                    Verify the actual quantity; this is not a confirmed count.
                  </Body>
                )}
                <Field
                  testID="tool-movement-quantity"
                  label={`${action.kind === "return" ? "Quantity to return" : action.kind === "allocate" ? "Quantity to allocate" : "Quantity to add"} (${action.item.unit})`}
                  value={quantity}
                  onChangeText={setQuantity}
                  keyboardType="decimal-pad"
                />
                <Field
                  testID="tool-movement-note"
                  label="Reason / condition note"
                  value={note}
                  onChangeText={setNote}
                />
                <Button title="Review movement" disabled={!valid} onPress={() => setReview(true)} />
              </>
            ) : (
              <>
                <Body>
                  {action.kind === "existing"
                    ? "Record with rig"
                    : action.kind === "allocate"
                      ? "Allocate"
                      : "Return"}{" "}
                  {quantity} {action.item.unit}
                  {origin ? ` · ${origin.bin_code}` : ""}
                  {needsBin ? ` → ${bins.data?.find((row) => row.id === bin)?.code || bin}` : ""}
                </Body>
                <Body>{note}</Body>
                <Label>
                  Expected rig balance after saving:{" "}
                  {action.item.rig_quantity +
                    (action.kind === "return" ? -Number(quantity) : Number(quantity))}{" "}
                  {action.item.unit}
                </Label>
                <Body>
                  {action.kind === "existing"
                    ? "Adds the actual rig quantity to the recorded total. Warehouse inventory and product stock do not change."
                    : `Warehouse change: ${action.kind === "allocate" ? "−" : "+"}${quantity}. Rig change: ${action.kind === "allocate" ? "+" : "−"}${quantity}. Total recorded stays unchanged.`}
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
        ) : null}
      </Sheet>
    </View>
  )
}
