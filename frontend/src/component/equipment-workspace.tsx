import { changeEquipmentPage, equipmentPage } from "feature/equipment/model/pagination"
import { TermEditor } from "component/term-editor"
import { NicknameChip } from "feature/equipment/component/nickname-chip"
import { EquipmentLocation } from "feature/equipment/component/equipment-location"
import { SerialField } from "feature/equipment/component/serial-field"
import { KitEditor } from "feature/equipment/component/kit-editor"
import { ProfileOption } from "feature/equipment/component/profile-option"
import {
  equipmentProfile,
  validKit,
  kitPayload,
  type KitDraft,
} from "feature/equipment/model/setup"
import { RecordTable } from "feature/equipment/component/record-table"
import { MaintenanceStatus } from "feature/equipment/component/maintenance-status"
import { printEquipmentLabel } from "feature/equipment/service/print-label"
import { ReferencePhoto } from "feature/equipment/component/reference-photo"
import { TabStrip } from "component/tab-strip"
import { EquipmentLinkedImport } from "component/equipment-linked-import"
import { recordDate } from "lib/type/equipment-handover"
import { EquipmentCsvImport } from "component/equipment-csv-import"
import { exportRegistryCsv } from "lib/tool/equipment-csv"
import { useState } from "react"
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import { Image } from "expo-image"
import { useRouter, usePathname } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { PATH } from "route/path"
import { isRegionalManager, useAuth } from "state/auth"
import { api, fileUrl } from "lib/api"
import { useApi } from "lib/hook"
import {
  Body,
  Button,
  Card,
  ChipRow,
  EmptyState,
  ErrorState,
  Field,
  H1,
  H3,
  Icon,
  Label,
  Loading,
  Row,
  Sheet,
  StatusPill,
  useToast,
} from "component/ui"
import { spacing, useTheme } from "design/theme"

type ViewKind = "registry" | "loan" | "handover"
type RecordRow = {
  id: string
  code?: string
  name?: string
  kit_missing_total?: number
  kit_incomplete?: boolean
  nicknames?: string[]
  nickname?: string
  serial_number?: string
  equipment_type?: string
  category?: string
  make_model?: string
  identifier?: string
  registration_expiry?: string
  next_service_date?: string
  maintenance_status?: string
  track_service?: boolean
  track_registration?: boolean
  service_overdue?: boolean
  registration_expired?: boolean
  legion_id?: string
  registration_number?: string
  asset_status?: string
  last_serviced?: string
  csv_attachment_count?: number
  warehouse_id: string
  storage_location?: string
  display_status?: string
  reference_photos?: string[]
  photo_path?: string
  created_by?: string
  status?: string
  current_loan?: { driller_name: string; rig_number: string; checkout_at: string; due_at: string }
  last_holder?: string
  equipment_id?: string
  equipment_code?: string
  equipment_name?: string
  loan_id?: string
  action?: string
  at?: string
  condition?: string
  tracker_status?: string
  current_holder?: string
  last_confirmed_location?: string
  due_back?: string
  missing_items?: string
  latest_record_number?: string
  latest_handover_id?: string
  last_confirmed_at?: string
  record_number?: string
  event_time?: string
  handed_over_by?: string
  received_by?: string
  destination?: string
  accessory_check?: string
  missing_items_damage?: string
  photo_reference?: string
  driller_name?: string
  rig_number?: string
  due_at?: string
  notes?: string
  photos?: string[]
  collector_signed?: boolean
  recorded_by?: string
}
type Result = { items: RecordRow[]; total: number; page: number; has_more: boolean }
type Column = { label: string; value: (row: RecordRow) => string | undefined }
const columns: Record<ViewKind, Column[]> = {
  registry: [
    { label: "Kit ID", value: (r) => r.code },
    { label: "Equipment Name", value: (r) => r.name },
    { label: "Serial no.", value: (r) => r.serial_number },
    { label: "Identifier", value: (r) => r.identifier || r.legion_id },
    { label: "Home Base", value: (r) => r.warehouse_id },
    { label: "Maintenance", value: (r) => r.maintenance_status || "Not recorded" },
    { label: "Rego expiry", value: (r) => r.registration_expiry },
    { label: "Loan status", value: (r) => r.display_status },
  ],
  loan: [
    { label: "Kit ID", value: (r) => r.code },
    { label: "Status", value: (r) => r.tracker_status },
    { label: "Current holder", value: (r) => r.current_holder },
    { label: "Last confirmed location", value: (r) => r.last_confirmed_location },
    { label: "Due back", value: (r) => recordDate(r.due_back) },
    { label: "Condition", value: (r) => r.condition },
    { label: "Missing items", value: (r) => r.missing_items },
    { label: "Latest Record no. (RN)", value: (r) => r.latest_record_number },
    { label: "Last confirmed at", value: (r) => recordDate(r.last_confirmed_at) },
  ],
  handover: [
    { label: "Record no. (RN)", value: (r) => r.record_number },
    { label: "Kit ID", value: (r) => r.equipment_code },
    { label: "Action", value: (r) => r.action },
    { label: "Event time", value: (r) => recordDate(r.event_time) },
    { label: "Handed over by", value: (r) => r.handed_over_by },
    { label: "Received by", value: (r) => r.received_by },
    { label: "Rig no.", value: (r) => r.rig_number },
    { label: "Destination", value: (r) => r.destination },
    { label: "Warehouse", value: (r) => r.warehouse_id },
    { label: "Due back", value: (r) => recordDate(r.due_back) },
    { label: "Condition", value: (r) => r.condition },
    { label: "Accessory check", value: (r) => r.accessory_check },
    { label: "Missing items or damage", value: (r) => r.missing_items_damage },
    { label: "Photo reference", value: (r) => r.photo_reference },
    { label: "Notes", value: (r) => r.notes },
  ],
}
const tone = (value?: string) =>
  ({
    Active: "available",
    Inactive: "cancelled",
    Available: "available",
    Reserved: "on_hold",
    "Signed out": "checked_out",
    Overdue: "overdue",
    "In transit": "dispatched",
    "Needs inspection": "maintenance",
    Retired: "cancelled",
  })[value || ""] || "on_hold"

export function EquipmentWorkspace({ initialFilter = "all" }: { initialFilter?: string }) {
  const { colors } = useTheme()
  const { user } = useAuth()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const desktop = width >= 1000
  const actionStyle = desktop
    ? { minHeight: 40, paddingVertical: 6, paddingHorizontal: 12 }
    : undefined
  const router = useRouter()
  const focused = usePathname() === "/equipment"
  const toast = useToast()
  const query = useQueryClient()
  const [view, setView] = useState<ViewKind>(initialFilter === "all" ? "registry" : "loan")
  const [warehouse, setWarehouse] = useState(
    isRegionalManager(user) ? user.warehouse_id || "QLD" : "",
  )
  const [search, setSearch] = useState("")
  const [pagination, setPagination] = useState({ scope: "", page: 1 })
  const [filter, setFilter] = useState(initialFilter)
  const [tools, setTools] = useState(false)
  const [equipmentType, setEquipmentType] = useState("")
  const [maintenance, setMaintenance] = useState("")
  const [sort, setSort] = useState("code")
  const [direction, setDirection] = useState("asc")
  const [creating, setCreating] = useState(false)
  const [referencePhotos, setReferencePhotos] = useState<string[]>([])
  const [nicknames, setNicknames] = useState<string[]>([])
  const [contents, setContents] = useState<KitDraft[]>([])
  const [photoBusy, setPhotoBusy] = useState(false)
  const [draft, setDraft] = useState<Record<string, string>>({
    warehouse_id: user?.warehouse_id || "QLD",
  })
  const profile = equipmentProfile({
    ...draft,
    track_registration:
      draft.track_registration === undefined ? undefined : draft.track_registration === "yes",
    track_service: draft.track_service === undefined ? undefined : draft.track_service === "yes",
  })
  const [expanded, setExpanded] = useState<string | null>(null)
  const [serialBusy, setSerialBusy] = useState(false)
  const [locationPending, setLocationPending] = useState(false)
  const [locationSearch, setLocationSearch] = useState("")
  const [printing, setPrinting] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const scope = JSON.stringify([view, warehouse, search.trim(), locationSearch.trim(), filter, equipmentType, maintenance, sort, direction])
  const page = equipmentPage(pagination, scope)
  const setPage = (update: number | ((page: number) => number)) =>
    setPagination(current => changeEquipmentPage(current, scope, update))
  // Reset the cursor with the query, never request a new search at an old page.
  if (pagination.scope !== scope) setPagination({ scope, page: 1 })
  const data = useApi<Result>(
    `/equipment-record?view=${view}&warehouse_id=${warehouse}&q=${encodeURIComponent(search)}&location=${encodeURIComponent(locationSearch)}&page=${page}&status=${encodeURIComponent(filter)}&equipment_type=${encodeURIComponent(equipmentType)}&maintenance=${encodeURIComponent(maintenance)}&sort=${sort}&direction=${direction}`,
  )
  const options = useApi<{ type: string[]; asset_status: string[]; maintenance: string[] }>(
    "/equipment-option",
  )
  const title = {
    registry: "SIS Equipment Register",
    loan: "SIS Equipment Loan Tracker",
    handover: "SIS Equipment Handover Log",
  }[view]
  const changeView = (value: ViewKind) => {
    setView(value)
    setPage(1)
  }
  const open = (row: RecordRow) =>
    router.push({
      pathname: PATH.EQUIPMENT_DETAIL,
      params: { id: row.equipment_id || row.id, ...(row.loan_id ? { loan_id: row.loan_id } : {}) },
    })
  const openRecord = (row: RecordRow) =>
    router.push({
      pathname: PATH.EQUIPMENT_HANDOVER,
      params: {
        id: row.latest_record_number || row.record_number || row.latest_handover_id || row.id,
      },
    })
  const cell = (row: RecordRow, column: Column) =>
    (column.label === "Latest Record no. (RN)" && row.latest_handover_id) ||
    column.label === "Record no. (RN)" ? (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Open handover RN ${column.value(row) || "legacy"}`}
        onPress={() => openRecord(row)}
      >
        <Body
          numberOfLines={2}
          style={{ color: colors.onSurface, fontWeight: "600", fontSize: 13, lineHeight: 18 }}
        >
          {column.value(row) || "Legacy record"}
        </Body>
      </Pressable>
    ) : column.label === "Kit ID / equipment" ||
      column.label === "Kit ID" ||
      column.label === "Equipment Name" ? (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Open ${row.code || row.equipment_code}`}
        onPress={() => open(row)}
      >
        <Body
          numberOfLines={2}
          style={{ color: colors.onSurface, fontWeight: "600", fontSize: 13, lineHeight: 18 }}
        >
          {column.value(row)}
        </Body>
        {column.label === "Equipment Name" && <NicknameChip equipment={row} />}
        {column.label === "Equipment Name" && row.kit_incomplete && (
          <Body style={{ fontSize: 12, color: colors.error }}>Incomplete kit</Body>
        )}
      </Pressable>
    ) : column.label === "Maintenance" ? (
      row.track_service === false ? (
        <Body style={{ fontSize: 13 }}>Not applicable</Body>
      ) : (
        <MaintenanceStatus status={row.maintenance_status} overdue={row.service_overdue} />
      )
    ) : column.label === "Rego expiry" && row.registration_expired ? (
      <View>
        <Body style={{ fontSize: 12 }}>{row.registration_expiry}</Body>
        <StatusPill status="overdue" label="Expired" />
      </View>
    ) : column.label === "Loan status" ? (
      <StatusPill status={tone(row.display_status)} label={row.display_status} />
    ) : column.label === "Status" ? (
      <StatusPill
        status={tone(
          view === "registry"
            ? row.asset_status || "Active"
            : row.tracker_status || row.display_status,
        )}
        label={
          view === "registry"
            ? row.asset_status || "Active"
            : row.tracker_status || row.display_status
        }
      />
    ) : column.label === "Attachments" ? (
      <View style={{ gap: spacing.sm }}>
        {row.photo_path && (
          <Image
            source={{ uri: fileUrl(row.photo_path) }}
            accessibilityLabel={row.name}
            style={{ width: 76, height: 76 }}
            contentFit="contain"
          />
        )}
        <Body style={{ fontSize: 13, lineHeight: 18 }}>{column.value(row)}</Body>
      </View>
    ) : (
      <Body style={{ fontSize: 13, lineHeight: 18 }}>{column.value(row) || "—"}</Body>
    )
  const print = async (row: RecordRow) => {
    if (printing) return
    setPrinting(row.id)
    try {
      await printEquipmentLabel({ id: row.id, code: row.code || "", name: row.name || "Equipment" })
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not print equipment label", "error")
    } finally {
      setPrinting(null)
    }
  }
  const actions = (row: RecordRow) =>
    desktop ? (
      <Row style={{ gap: 0 }}>
        {view !== "handover" && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Print label for ${row.code}`}
            accessibilityState={{ disabled: !!printing }}
            disabled={!!printing}
            onPress={() => {
              void print(row)
            }}
            style={{ padding: 6, opacity: printing ? 0.5 : 1 }}
          >
            <Icon name="printer" size={20} color={colors.onSurface} />
          </Pressable>
        )}
        {view === "registry" && user?.role === "admin" && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit ${row.code}`}
            onPress={() =>
              router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: row.id, edit: "1" } })
            }
            style={{ padding: 6 }}
          >
            <Icon name="pencil" size={18} color={colors.onSurface} />
          </Pressable>
        )}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open ${row.code || row.equipment_code}`}
          onPress={() => (view === "handover" ? openRecord(row) : open(row))}
          style={{ padding: 6 }}
        >
          <Icon name="chevron-right" size={20} color={colors.onSurface} />
        </Pressable>
      </Row>
    ) : (
      <View style={{ gap: spacing.sm }}>
        {view === "registry" && user?.role === "admin" && (
          <Button
            title="Edit equipment"
            icon="pencil"
            variant="secondary"
            onPress={() =>
              router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: row.id, edit: "1" } })
            }
          />
        )}
        {view !== "handover" && (
          <Button
            title="Print equipment label"
            icon="printer"
            variant="secondary"
            loading={printing === row.id}
            disabled={!!printing && printing !== row.id}
            onPress={() => {
              void print(row)
            }}
          />
        )}
        <Button
          title={view === "handover" ? "View history & evidence" : "Open kit"}
          variant="secondary"
          onPress={() => (view === "handover" ? openRecord(row) : open(row))}
        />
        {view !== "handover" && row.status === "available" && (
          <Button
            title="Sign out"
            onPress={() =>
              router.push({
                pathname: PATH.EQUIPMENT_ACTION,
                params: { id: row.id, mode: "checkout" },
              })
            }
          />
        )}
        {view !== "handover" && row.status === "checked_out" && (
          <Button
            title="Return kit"
            onPress={() =>
              router.push({
                pathname: PATH.EQUIPMENT_ACTION,
                params: { id: row.id, mode: "return" },
              })
            }
          />
        )}
      </View>
    )
  const save = async () => {
    if (
      busy ||
      photoBusy ||
      serialBusy ||
      locationPending ||
      !validKit(contents) ||
      !draft.name?.trim() ||
      !draft.category
    )
      return
    setBusy(true)
    try {
      const result = await api<{ id: string }>("/equipment", {
        method: "POST",
        body: {
          reference_photos: referencePhotos,
          kit_items: kitPayload(contents),
          track_registration: profile.registration,
          track_service: profile.service,
          generate_serial: draft.generate_serial === "yes",
          serial_reference_token: draft.serial_reference_token || null,
          legion_id: draft.legion_id || "",
          registration_number: draft.registration_number || "",
          storage_location_text: draft.storage_location_text || "",
          last_serviced: draft.last_serviced || "",
          asset_status: draft.asset_status || "Active",
          code: draft.code?.trim() || "",
          identifier: draft.identifier || "",
          registration_expiry: draft.registration_expiry || "",
          next_service_date: draft.next_service_date || "",
          maintenance_status: draft.maintenance_status || "",
          name: draft.name.trim(),
          nicknames,
          serial_number: draft.serial_number || "",
          category: draft.category,
          make_model: draft.make_model || "",
          warehouse_id: draft.warehouse_id,
          home_bin_id: draft.home_bin_id || null,
        },
      })
      await query.invalidateQueries()
      setCreating(false)
      setReferencePhotos([])
      setContents([])
      setNicknames([])
      setDraft({ warehouse_id: user?.warehouse_id || "QLD" })
      toast("Kit added to Equipment Register")
      router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: result.id } })
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add kit", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="equipment-workspace">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: desktop ? spacing.md : spacing.lg,
          paddingTop: insets.top + spacing.md,
          gap: desktop ? spacing.sm : spacing.lg,
          paddingBottom: insets.bottom + 90,
        }}
      >
        <Row style={{ justifyContent: "space-between", flexWrap: "wrap", gap: spacing.md }}>
          <View style={{ flex: 1, minWidth: 220, gap: spacing.sm }}>
            <Row style={{ justifyContent: "space-between" }}>
              <H1>Equipment</H1>
            </Row>
            {!desktop && (
              <Body>Register the kit → sign it out → record its return. No QR scan required.</Body>
            )}
          </View>
          <Button
            title="Add equipment"
            style={actionStyle}
            icon="plus"
            onPress={() => setCreating(true)}
          />
          <Button
            title="Export Excel"
            style={actionStyle}
            icon="file-excel"
            variant="secondary"
            onPress={() => router.push(PATH.EXPORT)}
          />
          <Button
            title="Scan QR"
            style={actionStyle}
            icon="qrcode-scan"
            variant="ghost"
            onPress={() => router.push(PATH.SCAN)}
          />
        </Row>
        <TabStrip
          testIDPrefix="equipment-view"
          value={view}
          onChange={changeView}
          options={[
            { label: "Equipment Register", value: "registry" },
            { label: "Equipment Loan Tracker", value: "loan" },
            { label: "Equipment Handover Log", value: "handover" },
          ]}
        />
        <View style={{ flexDirection: desktop ? "row" : "column", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <Field
              label={desktop ? undefined : "Find equipment"}
              accessibilityLabel="Find equipment"
              style={desktop ? { minHeight: 40, height: 40, fontSize: 14 } : undefined}
              placeholder="Kit ID, equipment name, nickname or serial no. (log: kit, holder or rig)"
              value={search}
              onChangeText={(value) => {
                setSearch(value)
                setPage(1)
              }}
              maxLength={200}
            />
          </View>
          <ChipRow
            testIDPrefix="equipment-warehouse"
            value={warehouse}
            onChange={(value) => {
              setWarehouse(value)
              setPage(1)
            }}
            options={(isRegionalManager(user)
              ? [user.warehouse_id || "QLD"]
              : ["", "QLD", "NSW"]
            ).map((value) => ({ value, label: value || "All warehouses" }))}
          />
        </View>
        {view !== "handover" && (
          <Field
            testID="equipment-location-search"
            accessibilityLabel="Search equipment location"
            placeholder="Location: bin, yard, container or storeroom"
            value={locationSearch}
            onChangeText={(value) => {
              setLocationSearch(value)
              setPage(1)
            }}
            maxLength={200}
            style={desktop ? { minHeight: 40, height: 40, fontSize: 14 } : undefined}
          />
        )}
        {!desktop && view !== "handover" && (
          <ChipRow
            testIDPrefix="equipment-record-filter"
            value={filter}
            onChange={(value) => {
              setFilter(value)
              setPage(1)
            }}
            options={[
              { label: "All", value: "all" },
              { label: "Available", value: "available" },
              { label: "Signed out", value: "out" },
              { label: "Overdue", value: "overdue" },
              { label: "With me", value: "mine" },
            ]}
          />
        )}
        <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
          {view !== "handover" && (
            <Button
              style={actionStyle}
              title={`Filter & sort${equipmentType || maintenance || filter !== "all" ? " •" : ""}`}
              icon="filter-variant"
              variant="secondary"
              onPress={() => setTools(true)}
            />
          )}
          {user?.role === "admin" &&
            (view === "registry" ? (
              <EquipmentCsvImport compact={desktop} />
            ) : (
              <EquipmentLinkedImport compact={desktop} />
            ))}
          <Button
            title="Export CSV"
            style={actionStyle}
            icon="download"
            variant="secondary"
            onPress={async () => {
              try {
                await exportRegistryCsv(warehouse || undefined, view)
              } catch (error) {
                toast(error instanceof Error ? error.message : "Could not export CSV", "error")
              }
            }}
          />
        </Row>
        {!desktop && (
          <>
            <H3>{title}</H3>
            <Body>
              {view === "registry"
                ? "Select an asset for specifications, reference photos, contents and loan history."
                : view === "loan"
                  ? "Kit ID links to the register. Latest Record no. (RN) opens the exact handover record. Registry Active/Inactive remains separate from loan availability."
                  : "Every RN belongs to a registered kit. Confirmed tracking, sign-outs and returns retain their original action and evidence. Click an RN to inspect its details."}
            </Body>
          </>
        )}
        <Row style={{ justifyContent: "space-between" }}>
          <Label>
            {data.data?.total ?? 0} {view === "handover" ? "events" : "kits"}
          </Label>
          <Button
            title="Refresh"
            style={actionStyle}
            variant="ghost"
            onPress={() => {
              void data.refetch()
            }}
          />
        </Row>
        {data.isLoading ? (
          <Loading />
        ) : data.isError ? (
          <ErrorState message={data.error.message} onRetry={data.refetch} />
        ) : !data.data?.items.length ? (
          <EmptyState
            icon="toolbox-outline"
            title={
              search
                ? "No matching records"
                : view === "handover"
                  ? "No handovers recorded"
                  : view === "loan"
                    ? "No tracking records yet"
                    : "No equipment registered"
            }
            text={
              view === "handover"
                ? "Sign out a kit or record a return to create a log entry."
                : "Add your equipment to get started."
            }
          />
        ) : desktop ? (
          <RecordTable
            columns={[
              ...columns[view].map((column) => ({
                label: column.label,
                width:
                  (
                    {
                      "Kit ID": 112,
                      "Equipment Name": 240,
                      "Serial no.": 170,
                      Identifier: 96,
                      "Home Base": 88,
                      Maintenance: 180,
                      "Rego expiry": 120,
                      "Loan status": 128,
                    } as Record<string, number>
                  )[column.label] || 170,
                render: (row: RecordRow) => cell(row, column),
              })),
              { label: "Action", width: 128, render: actions },
            ]}
            rows={data.data.items}
            rowKey={(row) => row.id}
            maxHeight={Math.max(280, height * 0.65)}
          />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {data.data.items.map((row) => {
              const key = `${view}:${warehouse}:${row.id}`
              const isExpanded = expanded === key
              const kit = row.code || row.equipment_code || "Equipment"
              const status =
                view === "handover"
                  ? row.action || "Recorded"
                  : row.tracker_status || row.display_status || row.asset_status || "Unknown"
              return (
                <Card key={key} testID={`equipment-record-${row.id}`} style={{ gap: spacing.md }}>
                  <Pressable
                    testID={`equipment-toggle-${row.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${isExpanded ? "Collapse" : "Expand"} ${kit}${row.record_number ? ` RN ${row.record_number}` : ""}`}
                    accessibilityState={{ expanded: isExpanded }}
                    onPress={() => setExpanded(isExpanded ? null : key)}
                    style={{ minHeight: 48, gap: spacing.sm }}
                  >
                    <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                        <Body
                          numberOfLines={1}
                          style={{ color: colors.onSurface, fontWeight: "800" }}
                        >
                          {kit}
                        </Body>
                        <Body numberOfLines={1} style={{ fontSize: 13 }}>
                          {row.name || row.equipment_name || "Equipment"}
                          {view === "handover" && row.record_number
                            ? ` · RN ${row.record_number}`
                            : ""}
                        </Body>
                      </View>
                      <Icon
                        name={isExpanded ? "chevron-up" : "chevron-down"}
                        size={22}
                        color={colors.muted}
                      />
                    </Row>
                    {view !== "handover" && (
                      <View style={{ gap: 4 }}>
                        <NicknameChip equipment={row} />
                        <Body style={{ fontSize: 12 }}>
                          Serial: {row.serial_number || "Not recorded"}
                        </Body>
                      </View>
                    )}
                    <View style={{ alignItems: "flex-start", gap: 4 }}>
                      {row.kit_incomplete && (
                        <Body style={{ fontSize: 12, color: colors.error }}>Incomplete kit</Body>
                      )}
                      <StatusPill status={tone(status)} label={status} />
                      {row.service_overdue && !isExpanded && (
                        <StatusPill status="overdue" label="Service overdue" />
                      )}
                      {row.registration_expired && (
                        <StatusPill status="overdue" label="Rego expired" />
                      )}
                    </View>
                  </Pressable>
                  {isExpanded && (
                    <View
                      testID={`equipment-expanded-${row.id}`}
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: colors.border,
                        paddingTop: spacing.md,
                        gap: spacing.md,
                      }}
                    >
                      {columns[view].map((column) => (
                        <View key={column.label} style={{ gap: 5, alignItems: "flex-start" }}>
                          <Label>{column.label}</Label>
                          {cell(row, column)}
                        </View>
                      ))}
                      {view === "registry" && row.photo_path && (
                        <Image
                          source={{ uri: fileUrl(row.photo_path) }}
                          style={{ width: 100, height: 100 }}
                          contentFit="contain"
                        />
                      )}
                      {actions(row)}
                    </View>
                  )}
                </Card>
              )
            })}
          </View>
        )}
        <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <Button
            title="Previous"
            style={actionStyle}
            variant="secondary"
            disabled={page === 1 || data.isFetching}
            onPress={() => setPage((value) => value - 1)}
          />
          <Body>Page {page}</Body>
          <Button
            title="Next"
            style={actionStyle}
            variant="secondary"
            disabled={!data.data?.has_more || data.isFetching}
            onPress={() => setPage((value) => value + 1)}
          />
        </Row>
        <Body>
          Excel export contains all three tables for Microsoft Lists staging imports. It does not
          sync to Microsoft Lists automatically.
        </Body>
      </ScrollView>
      <Sheet visible={tools} onClose={() => setTools(false)}>
        <View style={{ gap: spacing.md }}>
          <H3>Filter & sort</H3>
          {desktop && (
            <>
              <Label>Loan status</Label>
              <ChipRow
                testIDPrefix="equipment-record-filter"
                value={filter}
                onChange={(value) => {
                  setFilter(value)
                  setPage(1)
                }}
                options={[
                  { value: "all", label: "All" },
                  { value: "available", label: "Available" },
                  { value: "out", label: "Signed out" },
                  { value: "overdue", label: "Overdue" },
                  { value: "mine", label: "With me" },
                ]}
              />
            </>
          )}
          <Label>Equipment type</Label>
          <ChipRow
            testIDPrefix="asset-type"
            value={equipmentType}
            onChange={(value) => {
              setEquipmentType(value)
              setPage(1)
            }}
            options={[
              { value: "", label: "All" },
              ...(options.data?.type || []).map((value) => ({ value, label: value })),
            ]}
          />
          <Label>Maintenance</Label>
          <ChipRow
            testIDPrefix="asset-maintenance"
            value={maintenance}
            onChange={(value) => {
              setMaintenance(value)
              setPage(1)
            }}
            options={[
              { value: "", label: "All" },
              ...(options.data?.maintenance || []).map((value) => ({ value, label: value })),
            ]}
          />
          <Label>Sort by</Label>
          <ChipRow
            testIDPrefix="asset-sort"
            value={sort}
            onChange={(value) => {
              setSort(value)
              setPage(1)
            }}
            options={[
              { value: "code", label: "Kit ID" },
              { value: "name", label: "Name" },
              { value: "registration_expiry", label: "Rego expiry" },
              { value: "next_service_date", label: "Next service" },
              { value: "maintenance_status", label: "Maintenance" },
            ]}
          />
          <ChipRow
            testIDPrefix="asset-direction"
            value={direction}
            onChange={(value) => {
              setDirection(value)
              setPage(1)
            }}
            options={[
              { value: "asc", label: "Ascending" },
              { value: "desc", label: "Descending" },
            ]}
          />
          <Button
            title="Reset"
            variant="ghost"
            onPress={() => {
              setFilter("all")
              setEquipmentType("")
              setMaintenance("")
              setSort("code")
              setDirection("asc")
              setPage(1)
            }}
          />
          <Button title="Done" onPress={() => setTools(false)} />
        </View>
      </Sheet>
      <Sheet
        visible={creating && focused}
        maxWidth={1000}
        header={
          <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <H3>Add equipment to register</H3>
            <Button
              title="Close"
              icon="close"
              variant="ghost"
              disabled={busy || photoBusy || serialBusy}
              onPress={() => setCreating(false)}
            />
          </Row>
        }
        footer={
          <Row style={{ justifyContent: "flex-end" }}>
            <Button
              title="Create equipment"
              loading={busy}
              disabled={
                photoBusy ||
                serialBusy ||
                locationPending ||
                !validKit(contents) ||
                !draft.name?.trim() ||
                !draft.category
              }
              onPress={save}
            />
          </Row>
        }
        onClose={() => {
          if (!busy && !photoBusy && !serialBusy) setCreating(false)
        }}
      >
        <View style={{ gap: spacing.lg }}>
          <View
            testID="equipment-create-field-grid"
            style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}
          >
            {(
              [
                ["code", "Kit ID (optional for ordinary equipment)"],
                ["name", "Equipment name"],
                ["legion_id", "Legion ID"],
                ["make_model", "Make / Model"],
                ["identifier", "Identifier (optional)"],
                ...(profile.registration
                  ? [
                      ["registration_number", "Registration no."],
                      ["registration_expiry", "Rego expiry (YYYY-MM-DD)"],
                    ]
                  : []),
                ...(profile.service
                  ? [
                      ["next_service_date", "Next service (YYYY-MM-DD)"],
                      ["last_serviced", "Last service (YYYY-MM-DD)"],
                    ]
                  : []),
              ] as const
            ).map(([key, label]) => (
              <View key={key} style={{ width: desktop ? "48%" : "100%", minWidth: 0 }}>
                <Field
                  key={key}
                  testID={`equipment-create-${key}`}
                  label={label}
                  value={draft[key] || ""}
                  editable={key !== "serial_number" || draft.generate_serial !== "yes"}
                  style={desktop ? { minHeight: 44, fontSize: 15 } : undefined}
                  maxLength={
                    key === "nickname" ? 80 : key === "code" || key === "serial_number" ? 100 : 160
                  }
                  onChangeText={(value) => setDraft((current) => ({ ...current, [key]: value }))}
                />
              </View>
            ))}
          </View>
          <SerialField
            testID="equipment-create-serial_number"
            value={draft.serial_number || ""}
            generated={draft.generate_serial === "yes"}
            onBusyChange={setSerialBusy}
            onChange={(serial_number) =>
              setDraft((current) => ({
                ...current,
                serial_number,
                generate_serial: "no",
                serial_reference_token: "",
              }))
            }
            onGenerated={(serial_number, serial_reference_token) =>
              setDraft((current) => ({
                ...current,
                serial_number,
                serial_reference_token,
                generate_serial: "yes",
              }))
            }
          />
          <ProfileOption
            registration={profile.registration}
            service={profile.service}
            onRegistration={(value) =>
              setDraft((current) => ({ ...current, track_registration: value ? "yes" : "no" }))
            }
            onService={(value) =>
              setDraft((current) => ({ ...current, track_service: value ? "yes" : "no" }))
            }
          />
          <TermEditor
            label="Equipment nicknames"
            values={nicknames}
            onChange={setNicknames}
            disabled={busy}
          />
          <KitEditor items={contents} onChange={setContents} />
          <ReferencePhoto
            paths={referencePhotos}
            onChange={setReferencePhotos}
            onBusyChange={setPhotoBusy}
            disabled={busy}
          />
          <Label>Equipment type</Label>
          {options.isError ? (
            <ErrorState message={options.error.message} onRetry={options.refetch} />
          ) : (
            <ChipRow
              testIDPrefix="equipment-create-type"
              value={draft.category || ""}
              onChange={(category) => setDraft((current) => ({ ...current, category }))}
              options={(options.data?.type || []).map((value) => ({ value, label: value }))}
            />
          )}
          {user?.role === "admin" && (
            <Button
              testID="equipment-manage-types"
              disabled={busy || photoBusy || serialBusy || locationPending}
              title="Manage equipment types"
              icon="cog-outline"
              variant="ghost"
              onPress={() =>
                router.push({ pathname: PATH.SETTING, params: { section: "equipment" } })
              }
            />
          )}
          {profile.service && (
            <>
              <Label>Maintenance status</Label>
              <ChipRow
                testIDPrefix="asset-create-maintenance"
                value={draft.maintenance_status || ""}
                onChange={(maintenance_status) =>
                  setDraft((current) => ({ ...current, maintenance_status }))
                }
                options={[
                  { value: "", label: "Not recorded" },
                  ...(options.data?.maintenance || []).map((value) => ({ value, label: value })),
                ]}
              />
            </>
          )}
          <Label>Equipment status</Label>
          <ChipRow
            testIDPrefix="equipment-create-asset-status"
            value={draft.asset_status || "Active"}
            onChange={(asset_status) => setDraft((current) => ({ ...current, asset_status }))}
            options={(options.data?.asset_status || ["Active", "Inactive"]).map((value) => ({
              value,
              label: value,
            }))}
          />
          <Label>Home base</Label>
          <ChipRow
            testIDPrefix="equipment-create-warehouse"
            value={draft.warehouse_id}
            onChange={(warehouse_id) =>
              setDraft((current) => ({
                ...current,
                warehouse_id,
                home_bin_id: "",
                storage_location_text: "",
              }))
            }
            options={(isRegionalManager(user) ? [user.warehouse_id || "QLD"] : ["QLD", "NSW"]).map(
              (value) => ({ value, label: value }),
            )}
          />
          <EquipmentLocation
            key={draft.warehouse_id}
            warehouse={draft.warehouse_id}
            onPendingChange={setLocationPending}
            binId={draft.home_bin_id || ""}
            text={draft.storage_location_text || ""}
            onChange={(home_bin_id, storage_location_text) =>
              setDraft((current) => ({ ...current, home_bin_id, storage_location_text }))
            }
          />
          <Body>
            Active kits start as Available. Inactive kits cannot be loaned. Add reference photos and
            expected contents before saving, or update them afterward. Signed out and Overdue are
            set by loan activity.
          </Body>
        </View>
      </Sheet>
    </View>
  )
}
