import { RigEquipmentAction } from "feature/rig/component/rig-equipment-action"
import { EquipmentLoanTable } from "feature/rig/component/equipment-loan-table"
import { warehouseIds, warehouseLabel } from "config/warehouse"
import { rigClassificationOptions, rigClassificationLabel } from "feature/rig/model/classification"
import { RigToolInventory } from "feature/rig/component/rig-tool-inventory"
import { RigContents } from "feature/rig/component/rig-contents"
import { StorageWorkspace } from "feature/storage/component/storage-workspace"
import { rigLabel } from "feature/rig/model/label"
import { AllocatedEquipment } from "feature/rig/component/allocated-equipment"
import { TermEditor } from "component/term-editor"
import { RigUsageScreen } from "feature/usage/screen/rig-usage"
import { TabStrip } from "component/tab-strip"
import { useState } from "react"
import { ScrollView, View, useWindowDimensions } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { fmtDate, useApi } from "lib/hook"
import { isStaff, isRegionalManager, roleLabel, useAuth } from "state/auth"
import { PATH } from "route/path"
import {
  IconButton,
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
  Mono,
  Row,
  Sheet,
  StatusPill,
  useToast,
} from "component/ui"
import { spacing, useTheme } from "design/theme"

export default function RigAccount() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { user } = useAuth()
  const router = useRouter()
  const toast = useToast()
  const qc = useQueryClient()
  const staff = isStaff(user)
  const q = useApi<any>(`/rig-accounts/${id}`)
  const supervisors = useApi<any[]>(staff ? "/rig-supervisors" : null)
  const [pastLoans,setPastLoans]=useState(false)
  const [tab, setTab] = useState("overview")
  const [edit, setEdit] = useState(false)
  const [transfer, setTransfer] = useState(false)
  const [destination, setDestination] = useState("")
  const [reason, setReason] = useState("")
  const [location, setLocation] = useState("")
  const [seniorDriller, setSeniorDriller] = useState("")
  const [requestStatus, setRequestStatus] = useState("all")
  const [nicknames, setNicknames] = useState<string[]>([])
  const [base, setBase] = useState("")
  const [classification, setClassification] = useState("")
  const [warehouse, setWarehouse] = useState("QLD")
  const [supervisor, setSupervisor] = useState("")
  const [busy, setBusy] = useState(false)
  const d = q.data
  const mutate = async (path: string, method: string, body: any, message: string) => {
    if (busy) return
    setBusy(true)
    try {
      await api(path, { method, body })
      setEdit(false)
      setTransfer(false)
      await qc.invalidateQueries()
      toast(message)
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save", "error")
    } finally {
      setBusy(false)
    }
  }
  const empty = (text: string) => <Body>{text}</Body>
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header
        title={d?.rig ? rigLabel(d.rig) : "Rig account"}
        right={d && <IconButton label="Print rig inventory" icon="printer" testID="rig-inventory-report" onPress={() => router.push({ pathname: PATH.RIG_INVENTORY_REPORT as any, params: { rig_id: id } })} />}
        subtitle={d?.rig.warehouse_id || "Configure warehouse assignment"}
      />
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={q.error.message} onRetry={q.refetch} />
      ) : (
        d && (
          <>
            <TabStrip
              testIDPrefix="rig-account-tab"
              value={tab}
              onChange={setTab}
              options={[
                { value: "overview", label: "Overview" },
                { value: "pallet", label: "Storage" },
                { value: "tool", label: "Tool" },
                { value: "contents", label: "Consumable & contents" },
                { value: "trip", label: "Trips" },
                { value: "loan", label: "Equipment" },
                { value: "request", label: "Requests" },
                ...(staff ? [{ value: "usage", label: "Usage" }] : []),
                { value: "history", label: "History" },
              ]}
            />
            {tab === "usage" ? (
              <RigUsageScreen key={id} rigId={id} embedded />
            ) : (
              <ScrollView
                automaticallyAdjustKeyboardInsets
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  padding: spacing.lg,
                  gap: spacing.lg,
                  paddingBottom: insets.bottom + spacing.xl,
                  width: "100%",
                  maxWidth: 1160,
                  alignSelf: "center",
                }}
              >
                {tab === "overview" && (
                  <>
                    <Card style={{ gap: spacing.md }}>
                      <H3>Rig details</H3>
                      <Label>Classification</Label>
                      <Body>{rigClassificationLabel(d.rig.classification)}</Body>
                      {!!d.rig.nicknames?.length && <Body>{d.rig.nicknames.join(" · ")}</Body>}
                      <Label>Current / previous identifiers</Label>
                      <Body>{(d.number_history || [d.rig.number]).join(" · ")}</Body>
                      <Label>Current location</Label>
                      <Body>{d.rig.current_location || "Not recorded"}</Body>
                      {d.rig.location_updated_at && (
                        <Label>Confirmed {fmtDate(d.rig.location_updated_at)}</Label>
                      )}
                      <Label>Senior driller</Label>
                      <Body>
                        {d.crew.find((member: any) => member.id === d.rig.senior_driller_id)
                          ?.name ||
                          d.crew
                            .filter((member: any) => member.role === "senior_driller")
                            .map((member: any) => member.name)
                            .join(", ") ||
                          "Not assigned"}
                      </Body>
                      <Label>Base area</Label>
                      <Body>{d.rig.base_area || "Not recorded"}</Body>
                      <Label>Senior drilling manager</Label>
                      <Body>{d.supervisor?.name || "Not assigned"}</Body>
                      {staff && (
                        <Button
                          title="Manage rig details"
                          variant="secondary"
                          onPress={() => {
                            setNicknames(d.rig.nicknames || [])
                            setBase(d.rig.base_area || "")
                            setClassification(d.rig.classification || "")
                            setWarehouse(d.rig.warehouse_id || "QLD")
                            setSupervisor(d.rig.supervisor_id || "")
                            setLocation(d.rig.current_location || "")
                            setSeniorDriller(d.rig.senior_driller_id || "")
                            setEdit(true)
                          }}
                        />
                      )}
                    </Card>
                    <Row style={{ flexWrap: "wrap" }}>
                      <Card style={{ flex: 1, minWidth: width < 380 ? "100%" : 140 }}>
                        <H3>
                          {d.pallets.filter((p: any) => p.status === "stored").length} pallets
                        </H3>
                        <Body>Stored in Operations</Body>
                      </Card>
                      <Card style={{ flex: 1, minWidth: width < 380 ? "100%" : 140 }}>
                        <H3>{d.upcoming.length} trips</H3>
                        <Body>Current & upcoming</Body>
                      </Card>
                      <Card style={{ flex: 1, minWidth: width < 380 ? "100%" : 140 }}>
                        <H3>{d.loans.filter((l: any) => l.status === "out").length} loans</H3>
                        <Body>Equipment signed out</Body>
                      </Card>
                    </Row>
                    <Card style={{ gap: spacing.sm }}>
                      <H3>Crew</H3>
                      {d.crew.length
                        ? d.crew.map((member: any) => (
                            <View key={member.id}>
                              <Body>{member.name}</Body>
                              <Label>{roleLabel(member.role)}</Label>
                            </View>
                          ))
                        : empty("No crew assigned. An administrator can assign users to this rig.")}
                    </Card>
                    <Card style={{ gap: spacing.sm }}>
                      {staff && <RigEquipmentAction id={id} rig={d.rig} />}
                    <AllocatedEquipment assets={d.allocated_equipment || []} loans={d.loans} />
                      <H3>Equipment on loan</H3>
                      {d.loans
                        .filter((loan: any) => ["out", "import_pending"].includes(loan.status))
                        .map((loan: any) => (
                          <View key={loan.id}>
                            <Body>
                              {loan.equipment_code} · {loan.equipment_name}
                            </Body>
                            <Label>
                              {loan.driller_name} · Due {fmtDate(loan.due_at)}
                            </Label>
                          </View>
                        ))}
                      {!d.loans.some((loan: any) =>
                        ["out", "import_pending"].includes(loan.status),
                      ) && <Body>No equipment currently recorded with this rig.</Body>}
                    </Card>
                    <Body>
                      Activity below shows up to 100 recent records per category. Pallet records
                      describe physical allocations and do not change inventory quantities.
                    </Body>
                  </>
                )}
                {tab === "contents" && (
                  <RigContents
                    id={id}
                    warehouse={d.rig.warehouse_id}
                    equipment={d.allocated_equipment || []}
                    loans={d.loans || []}
                  />
                )}
                {tab === "tool" && <RigToolInventory key={id} id={id} />}
                {tab === "pallet" && <StorageWorkspace warehouse={d.rig.warehouse_id} rigId={id} />}
                {tab === "trip" && (
                  <>
                    <H3>Current & upcoming trips</H3>
                    {!d.upcoming.length && empty("No current or upcoming trips.")}
                    {d.upcoming.map((t: any) => (
                      <Card key={t.id} style={{ gap: spacing.sm }}>
                        <Mono>{t.number}</Mono>
                        <Body>{t.site || "Site not recorded"}</Body>
                        <Label>
                          {t.start_date} – {t.end_date}
                        </Label>
                        <StatusPill status={t.status} />
                        {(staff || t.driller_id === user?.id) && (
                          <Button
                            title="View trip"
                            variant="ghost"
                            onPress={() =>
                              router.push({ pathname: PATH.TRIP_DETAIL, params: { id: t.id } })
                            }
                          />
                        )}
                      </Card>
                    ))}
                    <H3>Recent trip history</H3>
                    {d.trips
                      .filter((t: any) => !d.upcoming.some((u: any) => u.id === t.id))
                      .map((t: any) => (
                        <Card key={t.id}>
                          <Mono>{t.number}</Mono>
                          <Body>{t.site}</Body>
                          <Label>
                            {t.start_date} – {t.end_date}
                          </Label>
                          <StatusPill status={t.status} />
                        </Card>
                      ))}
                  </>
                )}
                {tab === "loan" && (
                  <>
                    {staff && <RigEquipmentAction id={id} rig={d.rig} />}
                    <AllocatedEquipment assets={d.allocated_equipment || []} loans={d.loans} />
                    <H3>{pastLoans?"Equipment loan history":"Currently on loan"}</H3>
                    <Button compact variant="secondary" title={pastLoans?"Show current loans":"Include returned equipment"} onPress={()=>setPastLoans(!pastLoans)}/>
                    <EquipmentLoanTable loans={pastLoans?d.loans:d.loans.filter((loan:any)=>loan.status === "out" && !loan.return_at)} />
                  </>
                )}
                {tab === "request" && (
                  <>
                    <H3>Take / return requests</H3>
                    <ChipRow
                      testIDPrefix="rig-request-status"
                      value={requestStatus}
                      onChange={setRequestStatus}
                      options={[
                        { value: "all", label: "All" },
                        { value: "pending", label: "Pending" },
                        { value: "approved", label: "Approved" },
                        { value: "rejected", label: "Rejected" },
                      ]}
                    />
                    {!d.requests.length && empty("No recorded requests for this rig.")}
                    {d.requests
                      .filter((r: any) => requestStatus === "all" || r.status === requestStatus)
                      .map((r: any) => (
                        <Card key={r.id} style={{ gap: spacing.sm }}>
                          <Mono>{r.number}</Mono>
                          <Body>
                            {r.type} · {fmtDate(r.created_at)}
                          </Body>
                          <StatusPill status={r.status} />
                          {(staff || r.submitted_by_id === user?.id) && (
                            <Button
                              title="View request"
                              variant="ghost"
                              onPress={() =>
                                router.push({ pathname: PATH.REQUEST_DETAIL, params: { id: r.id } })
                              }
                            />
                          )}
                        </Card>
                      ))}
                  </>
                )}
                {tab === "history" && (
                  <>
                    <H3>Rig identifier history</H3>
                    <Body>{(d.number_history || [d.rig.number]).join(" · ")}</Body>
                    <Body>
                      Historical records keep the number recorded at the time; matching activity is
                      included below.
                    </Body>
                    <H3>Stock movements</H3>
                    {!d.movements.length && empty("No stock movements recorded for this rig.")}
                    {d.movements.map((m: any) => (
                      <Card key={m.id}>
                        <Mono>{m.sku}</Mono>
                        <Body>
                          {m.delta > 0 ? "+" : ""}
                          {m.delta} · {m.bin_code}
                        </Body>
                        <Label>
                          {m.type} · {fmtDate(m.at)}
                        </Label>
                      </Card>
                    ))}
                    <H3>Rig account activity</H3>
                    {!d.history.length && empty("No rig account changes recorded yet.")}
                    {d.history.map((h: any) => (
                      <Card key={h.id}>
                        <Body>{h.action === "rig.warehouse_transfer"
                          ? `Home warehouse moved from ${warehouseLabel(h.from_warehouse)} to ${warehouseLabel(h.to_warehouse)}`
                          : h.action.replaceAll("rig.", "").replaceAll("_", " ")}</Body>
                          {h.reason && <Body>{h.reason}</Body>}
                        <Label>
                          {h.user_name} · {fmtDate(h.at)}
                        </Label>
                      </Card>
                    ))}
                  </>
                )}
              </ScrollView>
            )}
          </>
        )
      )}
      <Sheet
        header={
          <Row style={{ justifyContent: "space-between" }}>
            <H3>Manage rig</H3>
            <Button
              testID="rig-manage-back"
              title="Back"
              icon="arrow-left"
              variant="ghost"
              disabled={busy}
              onPress={() => setEdit(false)}
            />
          </Row>
        }
        testID="rig-manage-sheet"
        visible={edit}
        onClose={() => {
          if (!busy) setEdit(false)
        }}
      >
        <Label>Warehouse</Label>
        <ChipRow
          testIDPrefix="rig-warehouse"
          value={warehouse}
          onChange={(value) => {
            setWarehouse(value)
            setSupervisor("")
          }}
          options={(d?.rig.warehouse_id ? [d.rig.warehouse_id] : isRegionalManager(user) ? [user?.warehouse_id || "QLD"] : warehouseIds).map(
            (value) => ({ value, label: warehouseLabel(value) }),
          )}
        />
        {user?.role === "admin" && d?.rig.warehouse_id && (
          <Button title="Transfer home warehouse" variant="secondary" disabled={busy} onPress={() => {
            setDestination("")
            setReason("")
            setEdit(false)
            setTransfer(true)
          }} />
        )}
        <Field
          testID="rig-current-location"
          label="Current location / job site"
          value={location}
          onChangeText={setLocation}
          maxLength={300}
        />
        <Label>Senior driller (assigned crew)</Label>
        <ChipRow
          testIDPrefix="rig-senior-driller"
          value={seniorDriller}
          onChange={setSeniorDriller}
          options={[
            { value: "", label: "Unassigned" },
            ...(d?.crew || [])
              .filter((member: any) => member.role === "senior_driller")
              .map((member: any) => ({ value: member.id, label: member.name })),
          ]}
        />
        <Field label="Base area" value={base} onChangeText={setBase} maxLength={200} />
        <Label>Senior drilling manager</Label>
        {supervisors.isError ? (
          <ErrorState message={supervisors.error.message} onRetry={supervisors.refetch} />
        ) : (
          <ChipRow
            testIDPrefix="rig-supervisor"
            value={supervisor}
            onChange={setSupervisor}
            options={[
              { value: "", label: "Unassigned" },
              ...(supervisors.data || [])
                .filter((s) => s.warehouse_id === warehouse)
                .map((s) => ({ value: s.id, label: s.name })),
            ]}
          />
        )}
        <TermEditor
          label="Rig nicknames"
          values={nicknames}
          onChange={setNicknames}
          disabled={busy}
        />
        <Label>Rig classification</Label>
        <ChipRow
          testIDPrefix="rig-classification"
          value={classification}
          onChange={setClassification}
          options={rigClassificationOptions}
        />
        <Button
          title="Save rig details"
          disabled={
            JSON.stringify(nicknames) === JSON.stringify(d?.rig.nicknames || []) &&
            base.trim() === (d?.rig.base_area || "") &&
            classification === (d?.rig.classification || "") &&
            warehouse === (d?.rig.warehouse_id || "") &&
            supervisor === (d?.rig.supervisor_id || "") &&
            location.trim() === (d?.rig.current_location || "") &&
            seniorDriller === (d?.rig.senior_driller_id || "")
          }
          loading={busy}
          onPress={() =>
            mutate(
              `/rig-accounts/${id}`,
              "PATCH",
              {
                nicknames,
                warehouse_id: warehouse,
                base_area: base.trim(),
                classification: classification || null,
                supervisor_id: supervisor || null,
                current_location: location.trim(),
                senior_driller_id: seniorDriller || null,
              },
              "Rig updated",
            )
          }
        />
      </Sheet>
      <Sheet visible={transfer} onClose={() => { if (!busy) setTransfer(false) }}>
        <H3>Transfer {d?.rig ? rigLabel(d.rig) : "rig"}</H3>
        <Body>Current home warehouse: {warehouseLabel(d?.rig.warehouse_id || "")}</Body>
        <Label>New home warehouse</Label>
        <ChipRow testIDPrefix="rig-transfer-destination" value={destination} onChange={setDestination} options={warehouseIds
          .filter(site => site !== d?.rig.warehouse_id)
          .map(site => ({ value: site, label: warehouseLabel(site) }))} />
        <Field label="Reason for transfer" value={reason} onChangeText={setReason} maxLength={500} />
        <Body>Past records keep their original warehouse. Stock, stored pallets and equipment stay at their recorded locations. Review crew access and reassign the rig’s managers after the move.</Body>
        <Row>
          <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setTransfer(false)} />
          <Button title={destination ? `Confirm transfer to ${warehouseLabel(destination)}` : "Confirm transfer"}
            loading={busy} disabled={!destination || !reason.trim()} onPress={() =>
              mutate(`/rig-accounts/${id}/transfer`, "POST", {
                from_warehouse: d.rig.warehouse_id,
                to_warehouse: destination,
                reason: reason.trim(),
              }, "Rig home warehouse transferred")
            } />
        </Row>
      </Sheet>
    </View>
  )
}
