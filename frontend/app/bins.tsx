import BulkLabel from "./bulk-label"
import { warehouseIds, warehouseOptions }           from "config/warehouse"
import { BinRepair }                                from "feature/warehouse/component/bin-repair"
import { BinEditor }                                from "feature/warehouse/component/bin-editor"
import { BinNamingGuide }                           from "feature/warehouse/component/bin-naming-guide"
import type { WarehouseLayout }                     from "lib/tool/warehouse-map"
import { PATH }                                     from "route/path"
import { useState }                                 from "react"
import { FlatList, Platform, RefreshControl, View } from "react-native"
import { useLocalSearchParams, useRouter }          from "expo-router"
import { useQueryClient }                           from "@tanstack/react-query"
import { useSafeAreaInsets }                        from "react-native-safe-area-context"
import { api }                                      from "lib/api"
import {
  createLabelPrintJob,
  printLabels,
  selectLabelPrinter,
  type LabelPrintJob,
  type LabelPrinter,
} from "lib/tool/label"
import { isRegionalManager, isStaff, useAuth } from "state/auth"
import { useApi } from "lib/hook"
import {
  Body,
  Button,
  Card,
  ChipRow,
  EmptyState,
  ErrorState,
  Field,
  H3,
  Header,
  IconButton,
  Label,
  Loading,
  Mono,
  Row,
  Sheet,
  useToast,
} from "component/ui"
import { makeStyles, spacing, useTheme } from "design/theme"

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  chips: { borderBottomWidth: 1, borderBottomColor: c.divider },
}))

export default function Bins() {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const toast = useToast()
  const qc = useQueryClient()
  const { user } = useAuth()
  const canManage = user?.role === "admin"
  const [bulk, setBulk] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [removing, setRemoving] = useState<any>(null)
  const [removeCode, setRemoveCode] = useState("")
  const [removeReason, setRemoveReason] = useState("")
  const [archiving, setArchiving] = useState(false)
  const params = useLocalSearchParams<{ wh?: string; create?: string; code?: string }>()
  const [warehouse, setWarehouse] = useState(user?.warehouse_id || "QLD")
  const wh = isRegionalManager(user)
    ? user.warehouse_id || "QLD"
    : warehouseIds.includes(params.wh || "")
      ? params.wh!
      : warehouse
  const setWh = (value: string) => {
    setWarehouse(value)
    router.setParams({ wh: value })
  }
  const q = useApi<any[]>(`/bins?warehouse_id=${wh}`)
  const [open, setOpen] = useState(false)
  const [codeDraft, setCode] = useState<string | null>(null)
  const code = codeDraft ?? (params.create === "1" ? params.code || "" : "")
  const closeForm = () => {
    setOpen(false)
    setCode(null)
    router.setParams({ create: undefined, code: undefined })
  }
  const [zone, setZone] = useState("")
  const [desc, setDesc] = useState("")
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [printer, setPrinter] = useState<LabelPrinter | null>(null)
  const [settingUp, setSettingUp] = useState(false)
  const layout = useApi<WarehouseLayout>(`/warehouse-layout/${wh}`)
  const setupStoreroom = async () => {
    if (!layout.data || settingUp) return
    setSettingUp(true)
    try {
      await api(`/warehouse-layout/${wh}/setup`, {
        method: "POST",
        body: { expected_revision: layout.data.revision, include_storeroom: true },
      })
      await qc.invalidateQueries()
      toast("Storeroom Shelf and Stock storage locations are ready")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not set up Storeroom", "error")
    } finally {
      setSettingUp(false)
    }
  }
  const choosePrinter = async () => {
    try {
      setPrinter(await selectLabelPrinter())
    } catch (error) {
      toast(error instanceof Error ? error.message : "Printer selection was closed", "info")
    }
  }
  const [search, setSearch] = useState("")
  const phrase = search
    .trim()
    .toLowerCase()
    .replace(
      /^(sec[1-9]\d*-l[1-9]\d*-b)0*([1-9]\d*)$/,
      (_, prefix, bay) => `${prefix}${String(Number(bay)).padStart(2, "0")}`,
    )
  const words = phrase.split(/\s+/).filter(Boolean)
  const filtered = (q.data || []).filter((b) => {
    const text = [
      b.code,
      b.name,
      b.location_name,
      b.zone,
      b.area,
      b.description,
      ...(b.aliases || []),
      ...(b.nicknames || []),
      ...(b.section_aliases || []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
    return words.every((word) => text.includes(word))
  })

  const print = async (ids?: string[]) => {
    if (printing) return
    const selected = ids ?? (q.data || []).map((b) => b.id)
    if (!selected.length) return toast("No matching bins to print", "info")
    setPrinting(true)
    let job: LabelPrintJob | undefined
    try {
      job = createLabelPrintJob(printer?.url)
      const labels = []
      // Keep query strings small when printing many rack labels.
      for (let offset = 0; offset < selected.length; offset += 100) {
        const batch = selected.slice(offset, offset + 100)
        labels.push(
          ...(await api<any[]>(
            `/bins-labels?warehouse_id=${wh}&ids=${encodeURIComponent(batch.join(","))}`,
          )),
        )
      }
      if (labels.length !== selected.length)
        throw new Error("Some bins changed. Refresh the list before printing.")
      await printLabels(labels, job)
    } catch (e: any) {
      job?.close()
      toast(e.message || "Print failed", "error")
    } finally {
      setPrinting(false)
    }
  }
  const create = async () => {
    if (busy || !canManage) return
    if (!code.trim()) return toast("Enter a bin code", "error")
    setBusy(true)
    try {
      await api("/bins", {
        method: "POST",
        body: { code, warehouse_id: wh, zone, description: desc, name },
      })
      toast(`Bin ${code.toUpperCase()} created`)
      closeForm()
      setZone("")
      setDesc("")
      setName("")
      qc.invalidateQueries()
    } catch (e: any) {
      toast(e.message, "error")
    } finally {
      setBusy(false)
    }
  }
  const archive = async () => {
    if (
      !canManage ||
      !removing ||
      archiving ||
      removeCode.trim() !== removing.code ||
      removeReason.trim().length < 3
    )
      return
    setArchiving(true)
    try {
      await api(`/bins/${removing.id}`, {
        method: "DELETE",
        body: {
          expected_code: removeCode.trim(),
          warehouse_id: removing.warehouse_id || wh,
          reason: removeReason.trim(),
        },
      })
      toast(`Bin ${removing.code} archived`, "info")
      setRemoving(null)
      void qc.invalidateQueries()
    } catch (e: any) {
      toast(e.message, "error")
    } finally {
      setArchiving(false)
    }
  }

  if (bulk) return <View style={s.root}><Header title="Bins & QR labels" /><Button title="Back to bin locations" variant="ghost" onPress={() => setBulk(false)} /><BulkLabel embedded /></View>
  return (
    <View style={s.root} testID="bins-screen">
      <Header
        title="Bins"
        subtitle="Locations & QR labels"
        right={
          canManage ? (
            <IconButton testID="bins-new-button" icon="plus" onPress={() => setOpen(true)} />
          ) : undefined
        }
      />
      <Button title="Bulk print labels" variant="secondary" onPress={() => setBulk(true)} />
      {isStaff(user) && !isRegionalManager(user) && (
        <View style={s.chips}>
          <ChipRow
            testIDPrefix="bins-wh"
            value={wh}
            onChange={setWh}
            options={[
              ...warehouseOptions,
            ]}
          />
        </View>
      )}
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm }}>
        {canManage && (
          <Button
            testID="bins-add-location"
            title="Add bin location"
            icon="plus"
            onPress={() => setOpen(true)}
          />
        )}
        <Field
          testID="bins-search-input"
          label="Find bin or label"
          value={search}
          onChangeText={setSearch}
          placeholder="SEC1-L1-B01, label title, area or description"
          autoCapitalize="characters"
        />
        <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <Label>
            {filtered.length} of {q.data?.length || 0} {wh} bins
          </Label>
          {!!search && (
            <Button
              testID="bins-search-clear"
              title="Clear search"
              variant="ghost"
              onPress={() => setSearch("")}
            />
          )}
        </Row>
      </View>
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={(q.error as Error).message} onRetry={q.refetch} />
      ) : (
        <FlatList
          data={filtered}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(b) => b.id}
          contentContainerStyle={{
            padding: spacing.lg,
            gap: spacing.md,
            paddingBottom: insets.bottom + spacing.xl,
          }}
          refreshControl={
            <RefreshControl
              tintColor={colors.brandPrimary}
              refreshing={q.isRefetching}
              onRefresh={() => {
                void q.refetch()
              }}
            />
          }
          ListHeaderComponent={
            <View style={{ gap: spacing.md }}>
              {canManage &&
                ["STOREROOM-SHELF", "STOREROOM-STOCK"].some(
                  (code) => !q.data?.some((bin) => bin.code === code && bin.on_map),
                ) && (
                  <Button
                    testID="bins-setup-storeroom"
                    title="Set up Storeroom locations"
                    variant="secondary"
                    loading={settingUp}
                    disabled={!layout.data}
                    onPress={setupStoreroom}
                  />
                )}
              {Platform.OS === "ios" && (
                <Button
                  title={printer ? `Printer: ${printer.name}` : "Select printer"}
                  icon="printer"
                  variant="secondary"
                  onPress={choosePrinter}
                />
              )}
              <Body>
                Print opens the system dialog to choose your printer. Labels use 100 × 30 mm paper
                at 100% scale. Connect or install the printer on this device first.
              </Body>
              {canManage && (
                <Button
                  title="Edit layout / generate rack bins"
                  variant="secondary"
                  onPress={() => router.push({ pathname: PATH.WAREHOUSE_LAYOUT, params: { wh } })}
                />
              )}
              <Button
                testID="bins-print-all"
                title={`Print all ${wh} labels (100×30mm)`}
                icon="printer"
                loading={printing}
                disabled={!q.data?.length}
                onPress={() => print()}
              />
              {!!phrase && (
                <Button
                  testID="bins-print-matching"
                  title={`Print ${filtered.length} matching labels`}
                  icon="printer"
                  variant="secondary"
                  disabled={printing || !filtered.length}
                  onPress={() => print(filtered.map((b) => b.id))}
                />
              )}
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon="grid-off"
              title={phrase ? "No matching bins" : "No bins"}
              text={
                phrase
                  ? "Try a bin code, label title, area or description, or clear the search."
                  : "Set up your warehouse layout to add rack locations."
              }
            />
          }
          renderItem={({ item: b }) => (
            <Card
              testID={`bin-card-${b.code}`}
              onPress={() => router.push({ pathname: PATH.BIN_DETAIL, params: { id: b.id } })}
            >
              <Row>
                <View style={{ flex: 1, gap: 2 }}>
                  <Mono>{b.code}</Mono>
                  {!!b.name && <Body>{b.name}</Body>}
                  <Body>{[b.area || b.zone, b.description].filter(Boolean).join(" · ")}</Body>
                  <Label>{b.sku_count} SKU(s)</Label>
                  <Body style={{fontSize: 12}}>{b.allow_multiple_storage ? "Multiple storage allowed" : "Single storage"}</Body>
                </View>
                <IconButton
                  testID={`bin-print-${b.code}`}
                  icon="printer"
                  onPress={() => print([b.id])}
                />
                {canManage && (
                  <IconButton
                    testID={`bin-edit-${b.code}`}
                    icon="pencil"
                    onPress={() => setEditing(b)}
                  />
                )}
                {canManage && (
                  <IconButton
                    testID={`bin-archive-${b.code}`}
                    icon="archive-arrow-down-outline"
                    onPress={() => {
                      setRemoveCode("")
                      setRemoveReason("")
                      setRemoving(b)
                    }}
                  />
                )}
              </Row>
            </Card>
          )}
        />
      )}
      {canManage && layout.data && <BinRepair warehouse={wh} revision={layout.data.revision} />}
      {canManage && editing && <BinEditor bin={editing} close={() => setEditing(null)} />}
      <Sheet
        visible={canManage && !!removing}
        onClose={() => {
          if (!archiving) setRemoving(null)
        }}
        testID="bin-delete-confirmation"
      >
        <H3>Archive bin location?</H3>
        <Body>
          {removing?.code} · {removing?.warehouse_id || wh}
        </Body>
        <Body>
          This removes the bin from active location lists. Its history is retained. Bins with
          contents cannot be archived.
        </Body>
        <Field
          testID="bin-delete-code"
          label="Type the exact bin code to confirm"
          value={removeCode}
          onChangeText={setRemoveCode}
          editable={!archiving}
          autoCapitalize="characters"
        />
        <Field
          testID="bin-delete-reason"
          label="Reason (required)"
          value={removeReason}
          onChangeText={setRemoveReason}
          editable={!archiving}
          maxLength={500}
        />
        <Button
          testID="bin-delete-confirm"
          title="Confirm archive"
          variant="danger"
          loading={archiving}
          disabled={removeCode.trim() !== removing?.code || removeReason.trim().length < 3}
          onPress={archive}
        />
        <Button
          title="Cancel"
          variant="ghost"
          disabled={archiving}
          onPress={() => setRemoving(null)}
        />
      </Sheet>
      <Sheet
        visible={canManage && (open || params.create === "1")}
        onClose={() => {
          if (!busy) closeForm()
        }}
        testID="new-bin-sheet"
        header={
          <Row style={{ justifyContent: "space-between" }}>
            <H3>Add bin location · {wh}</H3>
            <Button
              testID="bin-exit-button"
              title="Close"
              icon="close"
              variant="ghost"
              disabled={busy}
              onPress={closeForm}
            />
          </Row>
        }
      >
        <Body>
          Creates a stock location without changing stock. To show it on the warehouse map,
          configure its area in the layout editor.
        </Body>
        <Button
          title="Open layout editor"
          variant="ghost"
          onPress={() => {
            closeForm()
            router.push({ pathname: PATH.WAREHOUSE_LAYOUT, params: { wh } })
          }}
        />
        <BinNamingGuide code={code} />
        <Field
          testID="bin-code-input"
          label="Bin code"
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          placeholder="SEC1-L2-B22"
        />
        <Field
          testID="bin-name-input"
          label="Label title (optional)"
          value={name}
          onChangeText={setName}
          autoCapitalize="characters"
          placeholder="BIN 22"
        />
        <Field
          testID="bin-zone-input"
          label="Zone"
          value={zone}
          onChangeText={setZone}
          placeholder="Aisle D"
        />
        <Field
          testID="bin-desc-input"
          label="Description"
          value={desc}
          onChangeText={setDesc}
          placeholder="Pallet racking level 1"
        />
        <Button
          testID="bin-create-button"
          title="Add bin location"
          icon="plus"
          loading={busy}
          onPress={create}
        />
        <Button title="Cancel" variant="ghost" disabled={busy} onPress={closeForm} />
      </Sheet>
    </View>
  )
}
