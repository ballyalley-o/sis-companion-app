import { useFeatures } from "lib/feature"
import { RegisterColumns, registerColumns, useRegisterColumns } from "feature/equipment/component/register-columns"
import { useQueryClient } from "@tanstack/react-query"
import { TabStrip } from "component/tab-strip"
import { PageNumber } from "component/table/page-number"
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
  IconButton,
  Label,
  Loading,
  Row,
  Sheet,
  StatusPill,
  useToast,
} from "component/ui"
import { warehouseIds, warehouseLabel } from "config/warehouse"
import { spacing, useTheme } from "design/theme"
import { Image } from "expo-image"
import { usePathname, useRouter } from "expo-router"
import { CurrentOwner } from "feature/equipment/component/current-owner"
import { EquipmentCreate } from "feature/equipment/component/equipment-create"
import { EquipmentCsvImport } from "feature/equipment/component/equipment-csv-import"
import { EquipmentLabelMenu } from "feature/equipment/component/equipment-label-menu"
import { EquipmentLinkedImport } from "feature/equipment/component/equipment-linked-import"
import { KitHighlight } from "feature/equipment/component/kit-highlight"
import { MaintenanceStatus } from "feature/equipment/component/maintenance-status"
import { NicknameChip } from "feature/equipment/component/nickname-chip"
import { RecordTable } from "feature/equipment/component/record-table"
import { useEquipmentCreate } from "feature/equipment/hook/use-equipment-create"
import { changeEquipmentPage, equipmentPage } from "feature/equipment/model/pagination"
import {
  columns,
  tone,
  type Column,
  type RecordRow,
  type Result,
  type ViewKind,
} from "feature/equipment/model/record"
import { exportRegistryCsv } from "feature/equipment/service/equipment-csv"
import { fileUrl } from "lib/api"
import { useApi } from "lib/hook"
import { useState } from "react"
import { Pressable, ScrollView, View, useWindowDimensions } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { PATH } from "route/path"
import { isRegionalManager, useAuth } from "state/auth"

export function EquipmentWorkspace({ initialFilter = "all" }: { initialFilter?: string }) {
  const features = useFeatures()
  const { colors } = useTheme()
  const { user } = useAuth()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const desktop = width >= 1000
  const router = useRouter()
  const focused = usePathname() === "/equipment"
  const toast = useToast()
  const query = useQueryClient()
  const creation = useEquipmentCreate(user?.warehouse_id || "QLD", {
    refresh: async () => {
      void query.invalidateQueries()
    },
    notify: toast,
    open: (id) => router.push({ pathname: PATH.EQUIPMENT_DETAIL, params: { id } }),
  })
  const [view, setView] = useState<ViewKind>(initialFilter === "all" ? "registry" : "loan")
  const [warehouse, setWarehouse] = useState(
    isRegionalManager(user) ? user.warehouse_id || "QLD" : ""
  )
  const [search, setSearch] = useState("")
  const [action, setAction] = useState("")
  const [hideRegistry, setHideRegistry] = useState(false)
  const [pagination, setPagination] = useState({ scope: "", page: 1 })
  const layout = useRegisterColumns(desktop && view === "registry" ? user?.id : undefined)
  const [filter, setFilter] = useState(initialFilter)
  const [files, setFiles] = useState(false)
  const [tools, setTools] = useState(false)
  const [equipmentType, setEquipmentType] = useState("")
  const [maintenance, setMaintenance] = useState("")
  const [sort, setSort] = useState("code")
  const [direction, setDirection] = useState("asc")
  const [expanded, setExpanded] = useState<string | null>(null)
  const [locationSearch, setLocationSearch] = useState("")
  const [labelAsset, setLabelAsset] = useState<RecordRow | null>(null)
  const printing = labelAsset?.id || null
  const scope = JSON.stringify([
    view,
    warehouse,
    search.trim(),
    locationSearch.trim(),
    action,
    hideRegistry,
    filter,
    equipmentType,
    maintenance,
    sort,
    direction,
  ])
  const page = equipmentPage(pagination, scope)
  const setPage = (update: number | ((page: number) => number)) =>
    setPagination((current) => changeEquipmentPage(current, scope, update))
  // Reset the cursor with the query, never request a new search at an old page.
  if (pagination.scope !== scope) setPagination({ scope, page: 1 })
  const data = useApi<Result>(
    `/equipment-record?view=${view}&warehouse_id=${warehouse}&q=${encodeURIComponent(
      search
    )}&location=${encodeURIComponent(locationSearch)}&page=${page}&status=${encodeURIComponent(
      filter
    )}&equipment_type=${encodeURIComponent(equipmentType)}&maintenance=${encodeURIComponent(
      maintenance
    )}&sort=${sort}&direction=${direction}&action=${encodeURIComponent(
      action
    )}&hide_registry=${hideRegistry}`
  )
  const options = useApi<{ type: string[]; asset_status: string[]; maintenance: string[] }>(
    "/equipment-option"
  )
  const title = {
    registry: "SIS Equipment Register",
    loan: "SIS Equipment Loan Tracker",
    handover: "SIS Equipment Handover Log",
  }[view]
  const changeView = (value: ViewKind) => {
    setView(value)
    setSort(value === "handover" ? "event_time" : "code")
    setDirection(value === "handover" ? "desc" : "asc")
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
          style={{ color: colors.info, fontWeight: "700", fontSize: 13, lineHeight: 18 }}
        >
          {column.value(row) || "Legacy record"}
        </Body>
      </Pressable>
    ) : column.label === "Kit ID / equipment" ||
      column.label === "Kit ID" ||
      column.label === "Equipment Name" ? (
      <View>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open ${row.code || row.equipment_code}`}
          onPress={() => open(row)}
        >
          <Body
            numberOfLines={2}
            style={{ color: colors.info, fontWeight: "700", fontSize: 13, lineHeight: 18 }}
          >
            {column.value(row)}
          </Body>
          {column.label === "Equipment Name" && <NicknameChip equipment={row} compact />}
        </Pressable>
        {column.label === "Equipment Name" && row.kit_incomplete && (
          <Body style={{ fontSize: 12, color: colors.error }}>Incomplete kit</Body>
        )}
      </View>
    ) : column.label === "Permanent allocation" && (view === "registry" || row.attached_to || row.optional_for?.length) ? (
      <CurrentOwner asset={row} compact />
    ) : column.label === "Maintenance" ? (
      row.track_service === false ? (
        <Body style={{ fontSize: 13 }}>Not applicable</Body>
      ) : (
        <MaintenanceStatus status={row.maintenance_status} overdue={row.service_overdue} />
      )
    ) : column.label === "Next due" ? (
      <View>
        <Body style={{ fontSize: 12 }}>{column.value(row)}</Body>
        {row.registration_expired && row.registration_expiry && <StatusPill status="overdue" label="Rego expired" />}
      </View>
    ) : row.attached_to && (column.label === "Loan status" || (view === "loan" && column.label === "Status")) ? (
      <View style={{ gap: 4, alignItems: "flex-start" }}>
        <StatusPill status="on_hold" label="Attached" />
        {row.overdue && <StatusPill status="overdue" label="Overdue" />}
      </View>
    ) : column.label === "Loan status" ? (
      <StatusPill status={tone(row.display_status)} label={row.display_status} />
    ) : column.label === "Status" ? (
      <StatusPill
        status={tone(
          view === "registry"
            ? row.asset_status || "Active"
            : row.tracker_status || row.display_status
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
    ) : desktop && view === "handover" && column.label === "Notes" ? (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Read full notes for handover RN ${row.record_number || "legacy"}`}
        onPress={() => openRecord(row)}
      >
        <Body numberOfLines={2} style={{ fontSize: 13, lineHeight: 18 }}>
          {column.value(row) || "—"}
        </Body>
      </Pressable>
    ) : (
      <Body numberOfLines={desktop ? 2 : undefined} style={{ fontSize: 13, lineHeight: 18 }}>
        {column.value(row) || "—"}
      </Body>
    )
  const print = (row: RecordRow) => setLabelAsset(row)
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
        {view !== "handover" && !row.attached_to && row.status === "available" && (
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
        {view !== "handover" && (!row.attached_to || row.attached_to.removable) && row.status === "checked_out" && (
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
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="equipment-workspace">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: spacing.lg,
          paddingTop: insets.top + spacing.md,
          gap: spacing.sm,
          paddingBottom: spacing.xl,
        }}
      >
        <Row style={{ justifyContent: "space-between", flexWrap: "wrap", gap: spacing.md }}>
          <View style={{ flexGrow: 1 }}>
            <H1>Equipment</H1>
          </View>
          {features.enabled("add_equipment") && (<Button
            title={width < 360 ? "Add kit" : "Add equipment"}
            icon={width >= 360 ? "plus" : undefined}
            onPress={() => creation.setCreating(true)}
          />)}
          {desktop ? (
            <Button
              title="Scan QR"
              icon="qrcode-scan"
              variant="ghost"
              onPress={() => router.push(PATH.SCAN)}
            />
          ) : (
            <IconButton icon="qrcode-scan" label="Scan QR" onPress={() => router.push(PATH.SCAN)} />
          )}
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
        <View
          style={{
            flexDirection: desktop ? "row" : "column",
            alignItems: desktop ? "center" : "stretch",
            gap: spacing.md,
          }}
        >
          <View style={desktop && { flex: 1 }}>
            <Field
              accessibilityLabel="Find equipment"
              placeholder={
                view === "handover"
                  ? "Kit, holder or rig"
                  : "Kit ID, name, nickname, content or serial no."
              }
              value={search}
              onChangeText={(value) => {
                setSearch(value)
                setPage(1)
              }}
              maxLength={200}
            />
          </View>
          {view !== "handover" && (
            <View style={desktop && { flex: 0.65 }}>
              <Field
                testID="equipment-location-search"
                accessibilityLabel="Search equipment location"
                placeholder="Bin, yard or storeroom"
                value={locationSearch}
                onChangeText={(value) => {
                  setLocationSearch(value)
                  setPage(1)
                }}
                maxLength={200}
              />
            </View>
          )}
          <ChipRow
            inset={0}
            testIDPrefix="equipment-warehouse"
            value={warehouse}
            onChange={(value) => {
              setWarehouse(value)
              setPage(1)
            }}
            options={(isRegionalManager(user)
              ? [user.warehouse_id || "QLD"]
              : ["", ...warehouseIds]
            ).map((value) => ({
              value,
              label: warehouseLabel(value) || (width < 380 ? "All" : "All warehouses"),
            }))}
          />
        </View>
        <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
          <Button
            title={`Filter & sort${
              view === "handover"
                ? action || hideRegistry
                  ? " •"
                  : ""
                : equipmentType || maintenance || filter !== "all"
                ? " •"
                : ""
            }`}
            icon={width < 360 ? undefined : "filter-variant"}
            variant="secondary"
            onPress={() => setTools(true)}
          />
          {desktop && view === "registry" && <RegisterColumns key={user?.id} setting={layout} />}
          {!desktop && (
            <Button
              title="Files"
              icon={width < 360 ? undefined : "file-swap-outline"}
              variant="secondary"
              onPress={() => setFiles((value) => !value)}
            />
          )}
          {(desktop || files) && (
            <>
              <Button
                title="Export Excel"
                icon="file-excel"
                variant="secondary"
                onPress={() => router.push(PATH.EXPORT)}
              />
              {user?.role === "admin" &&
                (view === "registry" ? <EquipmentCsvImport /> : <EquipmentLinkedImport />)}
              <Button
                title="Export CSV"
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
            </>
          )}
          <View style={{ flex: 1 }} />
          <Label>
            {data.data?.total ?? 0} {view === "handover" ? "events" : "kits"}
          </Label>
          <IconButton
            icon="refresh"
            label="Refresh"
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
            remote
            label={title}
            columns={[
              ...(view === "registry" ? registerColumns.filter(layout.visible) : columns[view]).map((column) => ({
                label: column.label,
                sortKey: column.sortKey,
                width:
                  (
                    {
                      "Kit ID": 112,
                      "Equipment Name": 264,
                      Accessories: 142,
                      Notes: 300,
                      "Serial no.": 145,
                      Identifier: 96,
                      "Home Base": 88,
                      Maintenance: 180,
                      "Next due": 168,
                      "Loan status": 128,
                    } as Record<string, number>
                  )[column.label] || 170,
                render: (row: RecordRow) => column.id === "accessories"
                  ? <KitHighlight row={row} compact />
                  : cell(row, column),
              })),
              {
                label: view === "handover" ? "View record" : "Action",
                width: 128,
                render: actions,
              },
            ]}
            sort={{ key: sort, direction: direction as "asc" | "desc" }}
            onSort={(value) => {
              setSort(value.key)
              setDirection(value.direction)
            }}
            rows={
              view === "handover"
                ? data.data.items.map((row) => ({ ...row, created_at: row.event_time }))
                : data.data.items
            }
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
                    accessibilityLabel={`${isExpanded ? "Collapse" : "Expand"} ${kit}${
                      row.record_number ? ` RN ${row.record_number}` : ""
                    }`}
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
                        <CurrentOwner asset={row} compact />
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
                      {row.attached_to && row.overdue && <StatusPill status="overdue" label="Overdue" />}
                      {row.service_overdue && !isExpanded && (
                        <StatusPill status="overdue" label="Service overdue" />
                      )}
                      {row.registration_expired && (
                        <StatusPill status="overdue" label="Rego expired" />
                      )}
                    </View>
                  </Pressable>
                  {view === "registry" && <KitHighlight row={row} />}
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
        <PageNumber
          page={page}
          pages={Math.ceil((data.data?.total || 0) / 50)}
          busy={data.isFetching}
          onChange={setPage}
        />
        <Body>
          Excel export contains all three tables for Microsoft Lists staging imports. It does not
          sync to Microsoft Lists automatically.
        </Body>
      </ScrollView>
      <EquipmentLabelMenu
        asset={
          labelAsset
            ? { ...labelAsset, code: labelAsset.code || "", name: labelAsset.name || "Equipment" }
            : null
        }
        onClose={() => setLabelAsset(null)}
      />
      <Sheet visible={tools} onClose={() => setTools(false)}>
        <View style={{ gap: spacing.md }}>
          <H3>Filter & sort</H3>
          {view === "handover" && (
            <>
              <Button
                title={hideRegistry ? "Show registry updates" : "Hide registry updates"}
                variant="secondary"
                onPress={() => {
                  if (action === "Registry updated") setAction("")
                  setHideRegistry(!hideRegistry)
                }}
              />
              <Label>Action</Label>
              <ChipRow
                testIDPrefix="handover-action"
                value={action}
                onChange={setAction}
                options={[
                  { value: "", label: "All actions" },
                  ...Array.from(new Set([...(data.data?.actions || []), action]))
                    .filter(Boolean)
                    .map((value) => ({ value, label: value })),
                ]}
              />
            </>
          )}
          {view !== "handover" && (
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
                  { value: "attached", label: "Attached" },
                  { value: "allocated", label: "Allocated" },
                  { value: "out", label: "Signed out" },
                  { value: "overdue", label: "Overdue" },
                  { value: "mine", label: "With me" },
                ]}
              />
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
                  ...(options.data?.type || []).map((value) => ({
                    value,
                    label: warehouseLabel(value),
                  })),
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
                  ...(options.data?.maintenance || []).map((value) => ({
                    value,
                    label: warehouseLabel(value),
                  })),
                ]}
              />
            </>
          )}
          <Label>Sort by</Label>
          <ChipRow
            testIDPrefix="asset-sort"
            value={sort}
            onChange={(value) => {
              setSort(value)
              if (value === "created_at") setDirection("desc")
              setPage(1)
            }}
            options={
              view === "handover"
                ? [
                    { value: "created_at", label: "Recently added" },
                    ...columns.handover
                      .filter((column) => column.sortKey)
                      .map((column) => ({ value: column.sortKey!, label: column.label })),
                  ]
                : [
                    { value: "created_at", label: "Recently added" },
                    { value: "code", label: "Kit ID" },
                    { value: "name", label: "Name" },
                    { value: "registration_expiry", label: "Rego expiry" },
                    { value: "next_service_date", label: "Next service" },
                    { value: "maintenance_status", label: "Maintenance" },
                    ...(view === "registry"
                      ? columns.registry
                          .filter(
                            (column) =>
                              column.sortKey &&
                              ![
                                "code",
                                "name",
                                "registration_expiry",
                                "maintenance_status",
                              ].includes(column.sortKey)
                          )
                          .map((column) => ({ value: column.sortKey!, label: column.label }))
                      : []),
                  ]
            }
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
      <EquipmentCreate
        model={creation}
        focused={focused}
        desktop={desktop}
        admin={user?.role === "admin"}
        warehouses={isRegionalManager(user) ? [user.warehouse_id || "QLD"] : warehouseIds}
        options={options}
        onManageTypes={() =>
          router.push({ pathname: PATH.SETTING, params: { section: "equipment" } })
        }
      />
    </View>
  )
}
