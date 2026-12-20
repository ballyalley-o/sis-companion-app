import { RecordTable } from "feature/equipment/component/record-table"
import { sortRows, Sort } from "component/table/sort"
import { PackingCatalogue } from "feature/tool/component/packing-catalogue"
import { useState } from "react"
import { randomUUID } from "expo-crypto"
import { ScrollView, View, useWindowDimensions } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { useApi, fmtDate } from "lib/hook"
import { isStaff, useAuth } from "state/auth"
import { warehouseOptions } from "config/warehouse"
import { useTheme } from "design/theme"
import { rigLabel } from "feature/rig/model/label"
import { RigToolInventory } from "feature/rig/component/rig-tool-inventory"
import { TabStrip } from "component/tab-strip"
import {
  Body,
  Button,
  Card,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Header,
  Label,
  Loading,
  Row,
  Sheet,
  useToast,
} from "component/ui"

type Tool = {
  tool_id: string
  name: string
  code: string
  unit: string
  kind?: "tool" | "equipment"
  category?: string
  aliases?: string[]
  quantity_recorded?: boolean
  home_warehouse_id: string
  minimum_quantity: number
  warehouse_quantity: number
  available_quantity: number
  all_rig_quantity: number
  total_quantity: number
  locations: { bin_id: string; bin_code: string; warehouse_quantity: number }[]
}
type Summary = {
  items: Tool[]
  history: {
    id: string
    at: string
    type: string
    tool_name: string
    delta: number
    quantity?: number
    rig_delta?: number
    unit: string
    user_name: string
    note: string
  }[]
}
export function ToolInventoryScreen() {
  const { user } = useAuth(),
    { colors } = useTheme(),
    insets = useSafeAreaInsets()
  const staff = isStaff(user),
    desktop = useWindowDimensions().width >= 900
  const unrestricted = ["admin", "general_manager", "administrator_2"].includes(user?.role || "")
  const [warehouse, setWarehouse] = useState(user?.warehouse_id || "QLD")
  const [tab, setTab] = useState("inventory"),
    [rig, setRig] = useState("")
  const [search, setSearch] = useState(""),
    [binSearch, setBinSearch] = useState("")
  const [editor, setEditor] = useState<{
    mode: "add" | "count" | "edit"
    tool?: Tool
    ref: string
  } | null>(null)
  const [kind, setKind] = useState("tool"),
    [category, setCategory] = useState("")
  const [kindFilter, setKindFilter] = useState("all")
  const [filterOpen, setFilterOpen] = useState(false)
  const [availability, setAvailability] = useState("all")
  const [sort, setSort] = useState<Sort>({ key: "name", direction: "asc" })
  const [name, setName] = useState(""),
    [code, setCode] = useState(""),
    [unit, setUnit] = useState("ea"),
    [minimum, setMinimum] = useState("0")
  const [bin, setBin] = useState(""),
    [quantity, setQuantity] = useState("0"),
    [note, setNote] = useState("")
  const [review, setReview] = useState(false),
    [busy, setBusy] = useState(false)
  const q = useApi<Summary>(`/tools?warehouse_id=${encodeURIComponent(warehouse)}`)
  const bins = useApi<{ id: string; code: string; active: boolean }[]>(
    editor && editor.mode !== "edit" ? `/bins?warehouse_id=${encodeURIComponent(warehouse)}` : null,
  )
  const rigs = useApi<{ id: string; number: string; warehouse_id: string }[]>(
    tab === "rig" ? "/rig-accounts" : null,
  )
  const query = useQueryClient(),
    toast = useToast()
  const open = (mode: "add" | "count" | "edit", tool?: Tool) => {
    setEditor({ mode, tool, ref: randomUUID() })
    setKind(tool?.kind || "tool")
    setCategory(tool?.category || "")
    setName(tool?.name || "")
    setCode(tool?.code || "")
    setUnit(tool?.unit || "ea")
    setMinimum(String(tool?.minimum_quantity || 0))
    setBin("")
    setBinSearch("")
    setQuantity("0")
    setNote("")
    setReview(false)
  }
  const items = sortRows(
    (q.data?.items || []).filter(
      (item) =>
        (kindFilter === "all" || (item.kind || "tool") === kindFilter) &&
        (availability === "all" ||
          (availability === "available" && item.available_quantity > 0) ||
          (availability === "low" &&
            item.quantity_recorded !== false &&
            item.available_quantity <= item.minimum_quantity) ||
          (availability === "unrecorded" && item.quantity_recorded === false)) &&
        `${item.name} ${item.code} ${(item.aliases || []).join(" ")} ${item.category || ""}`
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    ),
    sort,
    (item, key) =>
      ["warehouse_quantity", "all_rig_quantity", "total_quantity"].includes(key) &&
      item.quantity_recorded === false
        ? null
        : (item[key as keyof Tool] as string | number),
  )
  const quantityCell = (
    item: Tool,
    key: "warehouse_quantity" | "all_rig_quantity" | "total_quantity",
  ) => (
    <Body style={{ fontSize: 13 }}>
      {item.quantity_recorded === false ? "—" : `${item[key]} ${item.unit}`}
    </Body>
  )
  const actions = (item: Tool) =>
    staff ? (
      <Row style={{ gap: 4, flexWrap: "wrap" }}>
        <Button
          title="Quantity"
          variant="secondary"
          compact
          style={{ minHeight: desktop ? 34 : 44, paddingVertical: 4, paddingHorizontal: 8 }}
          onPress={() => open("count", item)}
        />
        {(unrestricted || item.home_warehouse_id === warehouse) && (
          <Button
            title="Edit"
            variant="ghost"
            compact
            style={{ minHeight: desktop ? 34 : 44, paddingVertical: 4, paddingHorizontal: 8 }}
            onPress={() => open("edit", item)}
          />
        )}
      </Row>
    ) : null
  const selected = bins.data?.find((row) => row.id === bin)
  const expected =
    editor?.tool?.locations.find((row) => row.bin_id === bin)?.warehouse_quantity || 0
  const valid =
    editor?.mode === "edit"
      ? !!name.trim() && Number.isFinite(Number(minimum)) && Number(minimum) >= 0
      : !!selected &&
        Number.isFinite(Number(quantity)) &&
        Number(quantity) >= 0 &&
        (editor?.mode === "add"
          ? !!name.trim() &&
            !!code.trim() &&
            !!unit.trim() &&
            Number.isFinite(Number(minimum)) &&
            Number(minimum) >= 0
          : note.trim().length >= 3)
  const save = async () => {
    if (!editor || !valid || busy) return
    setBusy(true)
    try {
      if (editor.mode === "add")
        await api("/tools", {
          method: "POST",
          body: {
            name,
            kind,
            category,
            code,
            unit,
            minimum_quantity: Number(minimum),
            warehouse_id: warehouse,
            bin_id: bin,
            quantity: Number(quantity),
            client_ref: editor.ref,
          },
        })
      else if (editor.mode === "edit")
        await api(`/tools/${editor.tool!.tool_id}`, {
          method: "PUT",
          body: { name, kind, category, minimum_quantity: Number(minimum) },
        })
      else
        await api(`/tools/${editor.tool!.tool_id}/count`, {
          method: "POST",
          body: {
            warehouse_id: warehouse,
            bin_id: bin,
            quantity: Number(quantity),
            expected_quantity: expected,
            note,
            client_ref: editor.ref,
          },
        })
      setEditor(null)
      await query.invalidateQueries()
      toast("Tool inventory updated")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save tool", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header
        back={false}
        title="Tool"
        subtitle="Separate inventory · warehouse and rig holdings"
      />
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: insets.bottom + 24,
          gap: 16,
          width: "100%",
          maxWidth: 1280,
          alignSelf: "center",
        }}
        keyboardShouldPersistTaps="handled"
      >
        {unrestricted && (
          <ChipRow
            testIDPrefix="tool-warehouse"
            value={warehouse}
            options={warehouseOptions}
            onChange={(value) => {
              setWarehouse(value)
              setRig("")
            }}
          />
        )}
        <TabStrip
          testIDPrefix="tool-section"
          value={tab}
          onChange={setTab}
          options={[
            { value: "inventory", label: "Tool inventory" },
            { value: "rig", label: "Rig allocation & return" },
            { value: "history", label: "History" },
          ]}
        />
        {tab === "rig" ? (
          <>
            <Label>Choose rig</Label>
            {rigs.isLoading ? (
              <Loading />
            ) : rigs.isError ? (
              <ErrorState message={rigs.error.message} onRetry={rigs.refetch} />
            ) : (
              <ChipRow
                testIDPrefix="tool-rig"
                value={rig}
                onChange={setRig}
                options={(rigs.data || [])
                  .filter((row) => row.warehouse_id === warehouse)
                  .map((row) => ({ value: row.id, label: rigLabel(row) }))}
              />
            )}
            {rig ? (
              <RigToolInventory key={rig} id={rig} />
            ) : (
              <Body>Choose a rig to allocate tools or record a return.</Body>
            )}
          </>
        ) : q.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={q.error.message} onRetry={q.refetch} />
        ) : tab === "history" ? (
          <>
            {q.data?.history.map((event) => (
              <Card key={event.id}>
                <Body>
                  {event.tool_name} ·{" "}
                  {event.type === "rig_tool_existing"
                    ? `Recorded with rig · +${event.quantity ?? event.rig_delta ?? 0}`
                    : `${event.type.replaceAll("_", " ")} · ${event.delta > 0 ? "+" : ""}${event.delta}`}{" "}
                  {event.unit}
                </Body>
                <Body>
                  {fmtDate(event.at)} · {event.user_name} · {event.note}
                </Body>
              </Card>
            ))}
            {!q.data?.history.length && <Body>No tool history yet.</Body>}
          </>
        ) : (
          <>
            <Body>
              Tool quantities are separate from product stock. Total owned = tools in this warehouse
              + tools allocated to its rigs.
            </Body>
            <Row>
              {staff && <Button title="Add tool" icon="plus" onPress={() => open("add")} />}
              <Button
                title="Refresh"
                variant="ghost"
                onPress={() => {
                  void q.refetch()
                }}
              />
            </Row>
            {user?.role === "admin" && <PackingCatalogue />}
            <ChipRow
              testIDPrefix="tool-kind"
              value={kindFilter}
              onChange={setKindFilter}
              options={[
                { value: "all", label: "All" },
                { value: "tool", label: "Tool" },
                { value: "equipment", label: "Equipment type" },
              ]}
            />
            <Field
              label="Find tool"
              value={search}
              onChangeText={setSearch}
              placeholder="Tool name or code"
            />
            <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <Label>
                {items.length} of {q.data?.items.length || 0} entries
              </Label>
              <Button
                title="Filter & sort"
                icon="filter-variant"
                variant="ghost"
                onPress={() => setFilterOpen(true)}
              />
            </Row>
            {desktop ? (
              <RecordTable<Tool>
                label="Tool inventory"
                rows={items}
                rowKey={(item) => item.tool_id}
                maxHeight={600}
                sort={sort}
                onSort={setSort}
                columns={[
                  {
                    label: "Tool",
                    sortKey: "name",
                    width: 300,
                    render: (item) => (
                      <View style={{ gap: 2 }}>
                        <Body style={{ fontSize: 13, fontWeight: "700" }}>{item.name}</Body>
                        <Body style={{ fontSize: 11 }}>
                          {item.category || (item.kind === "equipment" ? "Equipment type" : "Tool")}
                        </Body>
                        {item.quantity_recorded === false ? (
                          <Label>Quantity not recorded</Label>
                        ) : item.minimum_quantity > 0 &&
                          item.available_quantity <= item.minimum_quantity ? (
                          <Label>Low availability</Label>
                        ) : null}
                      </View>
                    ),
                  },
                  {
                    label: "Code",
                    sortKey: "code",
                    width: 110,
                    render: (item) => <Body style={{ fontSize: 12 }}>{item.code}</Body>,
                  },
                  {
                    label: "Warehouse",
                    sortKey: "warehouse_quantity",
                    width: 110,
                    render: (item) => quantityCell(item, "warehouse_quantity"),
                  },
                  {
                    label: "With rigs",
                    sortKey: "all_rig_quantity",
                    width: 100,
                    render: (item) => quantityCell(item, "all_rig_quantity"),
                  },
                  {
                    label: "Total owned",
                    sortKey: "total_quantity",
                    width: 110,
                    render: (item) => quantityCell(item, "total_quantity"),
                  },
                  ...(staff ? [{ label: "Manage", width: 200, render: actions }] : []),
                ]}
              />
            ) : (
              items.map((item) => (
                <Card key={item.tool_id} style={{ padding: 12, gap: 6 }}>
                  <Body style={{ fontSize: 15, fontWeight: "700" }}>{item.name}</Body>
                  <Body style={{ fontSize: 12 }}>
                    {item.code} · {item.category || "Tool"}
                  </Body>
                  <Body style={{ fontSize: 13 }}>
                    {item.quantity_recorded === false
                      ? "Quantity not recorded"
                      : `Warehouse ${item.warehouse_quantity} · With rigs ${item.all_rig_quantity} · Total ${item.total_quantity} ${item.unit}`}
                  </Body>
                  {actions(item)}
                </Card>
              ))
            )}
            {!items.length && !!q.data?.items.length && (
              <Body>No matching tool. Adjust the search or filter.</Body>
            )}
            {!q.data?.items.length && (
              <Body>
                No tools registered in {warehouse}. Add a tool with its own opening quantity.
                Products are not imported automatically.
              </Body>
            )}
          </>
        )}
      </ScrollView>
      <Sheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        header={
          <Row>
            <H3>Filter & sort</H3>
            <Button title="Close" variant="ghost" onPress={() => setFilterOpen(false)} />
          </Row>
        }
      >
        <View style={{ gap: 12 }}>
          <Label>Availability</Label>
          <ChipRow
            testIDPrefix="tool-availability"
            value={availability}
            onChange={setAvailability}
            options={[
              { value: "all", label: "All" },
              { value: "available", label: "Available" },
              { value: "low", label: "Low / empty" },
              { value: "unrecorded", label: "Unrecorded" },
            ]}
          />
          <Label>Sort by</Label>
          <ChipRow
            testIDPrefix="tool-sort"
            value={sort.key}
            onChange={(key) => setSort({ ...sort, key })}
            options={[
              { value: "name", label: "Name" },
              { value: "code", label: "Code" },
              { value: "warehouse_quantity", label: "Warehouse" },
              { value: "all_rig_quantity", label: "With rigs" },
              { value: "total_quantity", label: "Total owned" },
            ]}
          />
          <ChipRow
            testIDPrefix="tool-direction"
            value={sort.direction}
            onChange={(direction) => setSort({ ...sort, direction: direction as "asc" | "desc" })}
            options={[
              { value: "asc", label: "Ascending" },
              { value: "desc", label: "Descending" },
            ]}
          />
          <Button
            title="Reset"
            variant="ghost"
            onPress={() => {
              setAvailability("all")
              setKindFilter("all")
              setSort({ key: "name", direction: "asc" })
              setSearch("")
            }}
          />
        </View>
      </Sheet>
      <Sheet
        visible={!!editor}
        onClose={() => {
          if (!busy) setEditor(null)
        }}
        header={
          <Row>
            <H3>
              {editor?.mode === "add"
                ? "Add tool"
                : editor?.mode === "edit"
                  ? "Edit tool"
                  : "Manage tool quantity"}
            </H3>
            <Button title="Close" variant="ghost" disabled={busy} onPress={() => setEditor(null)} />
          </Row>
        }
      >
        {editor && (
          <View style={{ gap: 16 }}>
            {review ? (
              <>
                <H3>{name}</H3>
                <Body>
                  {code} · {warehouse} · {selected?.code}
                </Body>
                <Body>
                  {editor.mode === "add" ? "Opening quantity" : "Warehouse quantity"}: {quantity}{" "}
                  {unit}
                </Body>
                <Body>{note || "Opening tool inventory"}. Product stock will not change.</Body>
                <Button title="Confirm tool quantity" loading={busy} onPress={save} />
                <Button
                  title="Edit"
                  variant="ghost"
                  disabled={busy}
                  onPress={() => setReview(false)}
                />
              </>
            ) : (
              <>
                {editor.mode !== "count" ? (
                  <>
                    <Field label="Tool name" value={name} onChangeText={setName} />
                    {editor.mode === "add" && (
                      <>
                        <Field
                          label="Tool code"
                          value={code}
                          onChangeText={setCode}
                          autoCapitalize="characters"
                        />
                        <Field label="Unit" value={unit} onChangeText={setUnit} />
                      </>
                    )}
                    <ChipRow
                      testIDPrefix="tool-edit-kind"
                      value={kind}
                      onChange={setKind}
                      options={[
                        { value: "tool", label: "Tool" },
                        { value: "equipment", label: "Equipment type" },
                      ]}
                    />
                    <Field label="Category" value={category} onChangeText={setCategory} />
                    <Field
                      label="Minimum available quantity"
                      value={minimum}
                      onChangeText={setMinimum}
                      keyboardType="decimal-pad"
                    />
                  </>
                ) : (
                  <>
                    <H3>{name}</H3>
                    <Body>
                      {code} · Warehouse quantities only. Rig allocations remain unchanged.
                    </Body>
                  </>
                )}
                {editor.mode !== "edit" && (
                  <>
                    <Field
                      label="Find storage bin"
                      value={binSearch}
                      onChangeText={setBinSearch}
                      placeholder="Type bin location"
                    />
                    {bins.isError && (
                      <ErrorState message={bins.error.message} onRetry={bins.refetch} />
                    )}
                    {(bins.data || [])
                      .filter(
                        (row) =>
                          row.active !== false &&
                          row.code.toLowerCase().includes(binSearch.toLowerCase()),
                      )
                      .slice(0, 8)
                      .map((row) => (
                        <Button
                          key={row.id}
                          title={`${bin === row.id ? "✓ " : ""}${row.code}`}
                          variant="secondary"
                          onPress={() => {
                            setBin(row.id)
                            if (editor.mode === "count")
                              setQuantity(
                                String(
                                  editor.tool?.locations.find((l) => l.bin_id === row.id)
                                    ?.warehouse_quantity || 0,
                                ),
                              )
                          }}
                        />
                      ))}
                    {selected && <Body>Selected: {selected.code}</Body>}
                    <Field
                      label={
                        editor.mode === "add"
                          ? "Opening quantity"
                          : "Warehouse quantity after count / receipt"
                      }
                      value={quantity}
                      onChangeText={setQuantity}
                      keyboardType="decimal-pad"
                    />
                    {editor.mode === "count" && (
                      <>
                        <Body>
                          Currently recorded in this bin: {expected} {unit}
                        </Body>
                        <Field
                          label="Reason / condition note"
                          value={note}
                          onChangeText={setNote}
                        />
                      </>
                    )}
                  </>
                )}
                <Button
                  title={editor.mode === "edit" ? "Save tool details" : "Review tool quantity"}
                  disabled={!valid || busy}
                  loading={busy}
                  onPress={editor.mode === "edit" ? save : () => setReview(true)}
                />
              </>
            )}
          </View>
        )}
      </Sheet>
    </View>
  )
}
