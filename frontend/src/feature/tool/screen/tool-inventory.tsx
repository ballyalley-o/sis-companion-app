import { mismatchedCode, toolSequence } from "feature/tool/model/code-sequence"
import { useQueryClient } from "@tanstack/react-query"
import { CatalogueSuggestion } from "component/catalogue-choice"
import { GeneratedCodeField } from "component/generated-code-field"
import { TabStrip } from "component/tab-strip"
import { PageNumber } from "component/table/page-number"
import type { Sort } from "component/table/sort"
import { TermEditor } from "component/term-editor"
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
import { warehouseOptions } from "config/warehouse"
import { spacing, useTheme } from "design/theme"
import { randomUUID } from "expo-crypto"
import { useLocalSearchParams } from "expo-router"
import { ConversionHistory } from "feature/conversion/component/conversion-history"
import { InventoryConversion } from "feature/conversion/component/inventory-conversion"
import { DraftControls, useCatalogueDraft } from "feature/draft/catalogue"
import { RigToolInventory } from "feature/rig/component/rig-tool-inventory"
import { rigLabel } from "feature/rig/model/label"
import { PackingCatalogue } from "feature/tool/component/packing-catalogue"
import { ToolResults } from "feature/tool/component/tool-results"
import {
  EMPTY_TOOLS,
  indexTools,
  possibleDuplicates,
  selectTools,
  toolPage,
  type Tool,
} from "feature/tool/model/inventory-list"
import { api } from "lib/api"
import { fmtDate, useApi } from "lib/hook"
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react"
import { ScrollView, View, useWindowDimensions } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { isStaff, useAuth } from "state/auth"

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
  const { code: labelCode } = useLocalSearchParams<{ code?: string }>()
  const [search, setSearch] = useState(typeof labelCode === "string" ? labelCode : ""),
    [binSearch, setBinSearch] = useState("")
  useEffect(() => {
    if (typeof labelCode === "string") setSearch(labelCode)
  }, [labelCode])

  const [editor, setEditor] = useState<{
    mode: "add" | "count" | "edit"
    tool?: Tool
    ref: string
  } | null>(null)
  const [deleteError, setDeleteError] = useState("")
  const [deleteCode, setDeleteCode] = useState<string | null>(null)
  const [aliases, setAliases] = useState<string[]>([])
  const [kind, setKind] = useState("tool"),
    [category, setCategory] = useState("")
  const [codeFamily, setCodeFamily] = useState("general")
  const [kindFilter, setKindFilter] = useState("all")
  const [filterOpen, setFilterOpen] = useState(false)
  const [availability, setAvailability] = useState("all")
  const [sort, setSort] = useState<Sort>({ key: "created_at", direction: "desc" })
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
    editor && editor.mode !== "edit" ? `/bins?warehouse_id=${encodeURIComponent(warehouse)}` : null
  )
  const rigs = useApi<{ id: string; number: string; warehouse_id: string }[]>(
    tab === "rig" ? "/rig-accounts" : null
  )
  const query = useQueryClient(),
    toast = useToast()
  const open = useCallback((mode: "add" | "count" | "edit", tool?: Tool) => {
    setDeleteError("")
    setDeleteCode(null)
    setEditor({ mode, tool, ref: randomUUID() })
    setKind(tool?.kind || "tool")
    setCategory(tool?.category || "")
    setAliases(tool?.aliases || [])
    setName(tool?.name || "")
    setCode(tool?.code || "")
    setCodeFamily("general")
    setUnit(tool?.unit || "ea")
    setMinimum(String(tool?.minimum_quantity || 0))
    setBin("")
    setBinSearch("")
    setQuantity("0")
    setNote("")
    setReview(false)
  }, [])
  const snapshot = {
    name,
    code,
    unit,
    minimum,
    kind,
    category,
    codeFamily,
    aliases,
    bin,
    quantity,
    note,
    ref: editor?.ref,
  }
  const saved = useCatalogueDraft<typeof snapshot>("tool", warehouse)
  const resumeDraft = (id: string) => {
    const value = saved.load(id)
    if (!value) return
    setEditor({ mode: "add", ref: value.ref || randomUUID() })
    setName(value.name)
    setCode(value.code)
    setUnit(value.unit)
    setMinimum(value.minimum)
    setKind(value.kind)
    setCategory(value.category)
    setCodeFamily(value.codeFamily)
    setAliases(value.aliases)
    setBin(value.bin)
    setBinSearch("")
    setQuantity(value.quantity)
    setNote(value.note)
    setReview(false)
  }
  const deferredSearch = useDeferredValue(search)
  const duplicates = useMemo(
    () =>
      review && editor?.mode === "add"
        ? possibleDuplicates(q.data?.items || [], name, code, aliases)
        : [],
    [review, editor, q.data, name, code, aliases]
  )
  const index = useMemo(() => indexTools(q.data?.items || EMPTY_TOOLS), [q.data?.items])
  const items = useMemo(
    () => selectTools(index, deferredSearch, kindFilter, availability, sort),
    [index, deferredSearch, kindFilter, availability, sort]
  )
  const scope = JSON.stringify([
    warehouse,
    deferredSearch.trim().toLowerCase(),
    kindFilter,
    availability,
    sort.key,
    sort.direction,
  ])
  const [pagination, setPagination] = useState({ scope, page: 1 })
  const page = useMemo(
    () => toolPage(items, pagination.scope === scope ? pagination.page : 1),
    [items, pagination.scope, pagination.page, scope]
  )
  if (pagination.scope !== scope) setPagination({ scope, page: 1 })
  const selected = bins.data?.find((row) => row.id === bin)
  const expected =
    editor?.tool?.locations.find((row) => row.bin_id === bin)?.warehouse_quantity || 0
  const wrongSequence = editor?.mode === "add" && mismatchedCode(code, codeFamily)
  const valid =
    editor?.mode === "edit"
      ? !!name.trim() &&
        !!code.trim() &&
        !!unit.trim() &&
        Number.isFinite(Number(minimum)) &&
        Number(minimum) >= 0
      : !!selected &&
        Number.isFinite(Number(quantity)) &&
        Number(quantity) >= 0 &&
        (editor?.mode === "add"
          ? !wrongSequence &&
            !!name.trim() &&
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
            code_family: codeFamily,
            aliases,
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
          body: { name, code, unit, kind, category, aliases, minimum_quantity: Number(minimum) },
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
      if (editor.mode === "add") {
        saved.clear()
        setSort({ key: "created_at", direction: "desc" })
        setPagination({ scope, page: 1 })
      }
      setEditor(null)
      void query.invalidateQueries()
      toast("Tool inventory updated")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save tool", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header back={false} title="Tool" />
      <ScrollView
        contentContainerStyle={{
          padding: spacing.lg,
          paddingBottom: insets.bottom + 24,
          gap: spacing.md,
          width: "100%",
          maxWidth: 1520,
          alignSelf: "center",
        }}
        keyboardShouldPersistTaps="handled"
      >
        {unrestricted && (
          <ChipRow
            inset={0}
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
                    : `${event.type.replaceAll("_", " ")} · ${event.delta > 0 ? "+" : ""}${
                        event.delta
                      }`}{" "}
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
            <Row style={{ flexWrap: "wrap" }}>
              {staff && (
                <Button
                  title="Add tool"
                  icon="plus"
                  onPress={() => {
                    saved.reset()
                    open("add")
                  }}
                />
              )}
              <Button
                title="Refresh"
                variant="ghost"
                onPress={() => {
                  void q.refetch()
                }}
              />
              {user?.role === "admin" && <PackingCatalogue />}
            </Row>
            <View
              style={{
                flexDirection: desktop ? "row-reverse" : "column",
                gap: spacing.sm,
                alignItems: desktop ? "center" : "stretch",
              }}
            >
              <ChipRow
                inset={0}
                testIDPrefix="tool-kind"
                value={kindFilter}
                onChange={setKindFilter}
                options={[
                  { value: "all", label: "All" },
                  { value: "tool", label: "Tool" },
                  { value: "equipment", label: "Equipment type" },
                ]}
              />
              <View style={desktop && { flex: 1 }}>
                <Field
                  accessibilityLabel="Find tool"
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Tool name or code"
                />
              </View>
            </View>
            {search !== deferredSearch && (
              <View accessibilityLiveRegion="polite">
                <Body style={{ fontSize: 12 }}>Updating results…</Body>
              </View>
            )}
            <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <Label>
                {items.length} of {q.data?.items.length || 0} entries
              </Label>
              {desktop && (
                <Body style={{ color: colors.muted, fontSize: 12 }}>
                  Total owned includes warehouse and rig quantities.
                </Body>
              )}
              <Button
                title="Filter & sort"
                icon="filter-variant"
                variant="ghost"
                onPress={() => setFilterOpen(true)}
              />
            </Row>
            {!desktop && (
              <Body style={{ color: colors.muted, fontSize: 12 }}>
                Total owned includes warehouse and rig quantities.
              </Body>
            )}
            <ToolResults
              items={page.rows}
              desktop={desktop}
              staff={staff}
              unrestricted={unrestricted}
              warehouse={warehouse}
              sort={sort}
              onSort={(next) => {
                setPagination({ scope, page: 1 })
                setSort(next)
              }}
              open={open}
            />
            <PageNumber
              page={page.page}
              pages={page.pages}
              onChange={(page) => setPagination({ scope, page })}
            />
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
        <View style={{ gap: spacing.lg }}>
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
            onChange={(key) => setSort({ key, direction: key === "created_at" ? "desc" : "asc" })}
            options={[
              { value: "created_at", label: "Recently added" },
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
              setSort({ key: "created_at", direction: "desc" })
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
          <View style={{ gap: spacing.xl }}>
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
                {!!duplicates.length && (
                  <Card>
                    <H3>Possible duplicate</H3>
                    {duplicates.map(({ item }) => (
                      <Body key={item.tool_id}>
                        {item.code} · {item.name} · {item.category || item.unit}
                      </Body>
                    ))}
                    <Body>
                      {duplicates.some((d) => d.exact)
                        ? "This code is already in use. Edit the code to continue."
                        : "Check these matches before creating a separate tool."}
                    </Body>
                  </Card>
                )}
                <Button
                  title={duplicates.length ? "Create as a separate tool" : "Confirm tool quantity"}
                  disabled={
                    duplicates.some((d) => d.exact) ||
                    (editor.mode === "add" && (q.isFetching || !q.data))
                  }
                  loading={busy}
                  onPress={save}
                />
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
                    {editor.mode === "edit" && editor.tool && (
                      <>
                        <InventoryConversion
                          kind="tool"
                          item={{
                            id: editor.tool.tool_id,
                            name: editor.tool.name,
                            code: editor.tool.code,
                          }}
                          warehouse={warehouse}
                          disabled={
                            name !== editor.tool.name ||
                            code !== editor.tool.code ||
                            unit !== editor.tool.unit ||
                            category !== (editor.tool.category || "") ||
                            kind !== editor.tool.kind ||
                            Number(minimum) !== editor.tool.minimum_quantity ||
                            JSON.stringify(aliases) !== JSON.stringify(editor.tool.aliases || [])
                          }
                          onComplete={() => setEditor(null)}
                        />
                        <ConversionHistory kind="tool" id={editor.tool.tool_id} />
                      </>
                    )}
                    <DraftControls
                      heading="Tool details"
                      dirty={
                        saved.current
                          ? JSON.stringify(snapshot) !== JSON.stringify(saved.current.value)
                          : !!(
                              name ||
                              code ||
                              category ||
                              aliases.length ||
                              bin ||
                              note ||
                              quantity !== "0" ||
                              minimum !== "0" ||
                              unit !== "ea" ||
                              kind !== "tool" ||
                              codeFamily !== "general"
                            )
                      }
                      panel={editor.mode === "add"}
                      onDelete={saved.deleteDraft}
                      onNew={() => {
                        saved.reset()
                        open("add")
                      }}
                      hidden={editor.mode !== "add"}
                      drafts={saved.drafts}
                      current={saved.current}
                      busy={busy || !saved.ready || saved.writing}
                      onSave={(separate) => void saved.save(snapshot, name, separate)}
                      onResume={resumeDraft}
                    >
                      <Field label="Tool name" value={name} onChangeText={setName} />
                      {editor.mode === "add" ? (
                        <>
                          <Label>Tool code sequence</Label>
                          <ChipRow
                            testIDPrefix="tool-code-family"
                            value={codeFamily}
                            onChange={(family) => {
                              if (family === codeFamily) return
                              if (mismatchedCode(code, family)) setCode("")
                              setCodeFamily(family)
                            }}
                            options={toolSequence}
                          />
                          <GeneratedCodeField
                            label="Tool code"
                            value={code}
                            onChangeText={setCode}
                            autoCapitalize="characters"
                            generateLabel="Generate tool code"
                            generationKey={codeFamily}
                            generateCode={async () =>
                              (
                                await api<{ code: string }>(
                                  `/tool-code/generate?family=${codeFamily}`
                                )
                              ).code
                            }
                          />
                          {wrongSequence && (
                            <Body>Code does not match the selected sequence. Generate a new code or change the sequence.</Body>
                          )}
                        </>
                      ) : (
                        <Field
                          label="Tool code"
                          value={code}
                          onChangeText={setCode}
                          autoCapitalize="characters"
                        />
                      )}
                      <Field label="Unit" value={unit} onChangeText={setUnit} />
                      {editor.mode === "edit" && (
                        <Body>Changing the unit label does not convert existing quantities.</Body>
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
                      <CatalogueSuggestion
                        kind="tool_category"
                        value={category}
                        onSelect={setCategory}
                      />
                      <TermEditor
                        label="Tool nicknames"
                        values={aliases}
                        onChange={setAliases}
                        disabled={busy}
                      />
                      <Field
                        label="Minimum available quantity"
                        value={minimum}
                        onChangeText={setMinimum}
                        keyboardType="decimal-pad"
                      />
                    </DraftControls>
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
                          row.code.toLowerCase().includes(binSearch.toLowerCase())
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
                                    ?.warehouse_quantity || 0
                                )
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
                {editor.mode === "edit" && user?.role === "admin" && (
                  <>
                    {deleteCode === null ? (
                      <Button
                        title="Archive tool"
                        variant="ghost"
                        disabled={busy}
                        onPress={() => setDeleteCode("")}
                      />
                    ) : (
                      <>
                        <Body>
                          Archive {name}? History is retained. All warehouse and rig quantities must
                          be zero. Type {editor.tool?.code} to confirm.
                        </Body>
                        <Field
                          label="Confirm tool code"
                          value={deleteCode}
                          onChangeText={setDeleteCode}
                        />
                        <Button
                          title="Confirm archive tool"
                          disabled={busy || deleteCode !== editor.tool?.code}
                          loading={busy}
                          onPress={async () => {
                            if (busy || deleteCode !== editor.tool?.code) return
                            setBusy(true)
                            try {
                              await api(`/tools/${editor.tool!.tool_id}`, {
                                method: "DELETE",
                                body: { code: deleteCode, confirm: true },
                              })
                              const deletedId = editor.tool!.tool_id
                              const affected = {
                                predicate: (entry: { queryKey: readonly unknown[] }) => {
                                  const key = entry.queryKey[0]
                                  return (
                                    typeof key === "string" &&
                                    (key.startsWith("/tools?") ||
                                      /^\/rig-accounts\/[^/]+\/tools$/.test(key))
                                  )
                                },
                              }
                              await query.cancelQueries(affected)
                              query.setQueriesData<Summary>(affected, (current) =>
                                current
                                  ? {
                                      ...current,
                                      items: current.items.filter(
                                        (item) => item.tool_id !== deletedId
                                      ),
                                    }
                                  : current
                              )
                              setEditor(null)
                              void query.invalidateQueries()
                              toast("Tool archived")
                            } catch (error) {
                              const message =
                                error instanceof Error ? error.message : "Could not archive tool"
                              setDeleteError(message)
                              toast(message, "error")
                            } finally {
                              setBusy(false)
                            }
                          }}
                        />
                        {!!deleteError && <Body>{deleteError}</Body>}
                        <Button
                          title="Cancel deletion"
                          variant="ghost"
                          disabled={busy}
                          onPress={() => setDeleteCode(null)}
                        />
                      </>
                    )}
                  </>
                )}
                <Button
                  title={editor.mode === "edit" ? "Save tool details" : "Review tool quantity"}
                  disabled={!valid || busy}
                  loading={busy}
                  onPress={
                    editor.mode === "edit"
                      ? save
                      : async () => {
                          if (editor.mode === "add") {
                            setBusy(true)
                            try {
                              const latest = await q.refetch()
                              if (latest.isError || !latest.data) {
                                toast("Could not check the tool catalogue. Try again.", "error")
                                return
                              }
                            } finally {
                              setBusy(false)
                            }
                          }
                          setReview(true)
                        }
                  }
                />
              </>
            )}
          </View>
        )}
      </Sheet>
    </View>
  )
}
