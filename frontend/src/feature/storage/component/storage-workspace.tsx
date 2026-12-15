import { ReferencePhoto } from "feature/equipment/component/reference-photo"
import { rigOptionLabel } from "feature/rig/model/label"
import { useState } from "react"
import { View } from "react-native"
import { useRouter } from "expo-router"
import { useApi, fmtDate } from "lib/hook"
import { isStaff, useAuth } from "state/auth"
import { PATH } from "route/path"
import {
  Body,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  H3,
  Label,
  Loading,
  Row,
  StatusPill,
} from "component/ui"
import { useTheme } from "design/theme"
import type { MapSection } from "lib/tool/warehouse-map"
import type { StorageBin, StoragePlan, StorageRecord } from "feature/storage/model/type"
import { StorageEditor } from "feature/storage/component/storage-editor"
import { StorageRack } from "feature/storage/component/storage-rack"

export function StorageWorkspace({
  warehouse,
  rigId,
  section,
}: {
  warehouse: string
  rigId?: string
  section?: MapSection
}) {
  const { user } = useAuth(),
    staff = isStaff(user),
    router = useRouter(),
    { colors } = useTheme()
  const records = useApi<StorageRecord[]>(
    warehouse
      ? `/storage?warehouse_id=${encodeURIComponent(warehouse)}${rigId ? `&rig_id=${encodeURIComponent(rigId)}` : ""}`
      : null,
  )
  const bins = useApi<StorageBin[]>(
    warehouse ? `/bins?warehouse_id=${encodeURIComponent(warehouse)}` : null,
  )
  const [search, setSearch] = useState("")
  const [plan, setPlan] = useState<StoragePlan | null>(null)
  const [history, setHistory] = useState<string | null>(null)
  const visible = (records.data || []).filter((record) =>
    [
      record.reference,
      record.description,
      record.bin_code,
      record.department,
      record.rig_number,
      ...(record.nicknames || []),
    ]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase()),
  )
  if (!warehouse) return <Body>Assign the rig to a warehouse before adding storage.</Body>
  return (
    <View style={{ gap: 12 }}>
      <H3>{rigId ? "Rig storage" : "Storage register"}</H3>
      <Body>
        Record a pallet, stillage or tools without creating a product. Moves and sign-outs require
        Save and confirmation.
      </Body>
      {staff && (
        <Button testID="storage-add" title="Add storage" icon="plus" onPress={() => setPlan({})} />
      )}
      {section && staff && (
        <StorageRack
          section={section}
          bins={bins.data || []}
          records={records.data || []}
          onPlan={setPlan}
        />
      )}
      <Field
        label="Find storage"
        placeholder="Reference, nickname or bin"
        value={search}
        onChangeText={setSearch}
      />
      {records.isLoading ? (
        <Loading />
      ) : records.isError ? (
        <ErrorState message={records.error.message} onRetry={records.refetch} />
      ) : !visible.length ? (
        <EmptyState
          title="No storage found"
          text="Add a labelled pallet or storage record; a product is optional."
        />
      ) : (
        visible.map((record) => (
          <Card key={record.id} style={{ gap: 8 }}>
            <Row style={{ flexWrap: "wrap" }}>
              <H3>{record.reference}</H3>
              <StatusPill
                status={record.status === "stored" ? "available" : "returned"}
                label={record.status === "stored" ? "Stored" : "Signed out"}
              />
            </Row>
            <Label>
              {record.status === "stored"
                ? record.bin_code
                : `Collected by ${record.collected_by || "Not recorded"}`}
            </Label>
            <Label>
              Allocated to:{" "}
              {record.department ||
                (record.rig_id ? rigOptionLabel(record.rig_number || "Rig") : "Unassigned")}
            </Label>
            {!!record.photos?.length && <ReferencePhoto purpose="storage" paths={record.photos} />}
            {!!record.nicknames?.length && <Body>{record.nicknames.join(" · ")}</Body>}
            {!!record.description && <Body>{record.description}</Body>}
            <Body style={{ color: colors.muted }}>{fmtDate(record.updated_at)}</Body>
            <Row style={{ flexWrap: "wrap" }}>
              {record.status === "stored" && (
                <Button
                  title="View location"
                  variant="ghost"
                  onPress={() =>
                    router.push({
                      pathname: PATH.WAREHOUSE_MAP,
                      params: { wh: warehouse, bin_id: record.bin_id },
                    })
                  }
                />
              )}
              {staff && (
                <Button
                  testID={`storage-edit-${record.id}`}
                  title="Edit photos / allocation"
                  variant="secondary"
                  onPress={() => setPlan({ record, action: "edit" })}
                />
              )}
              {staff && (
                <Button
                  testID={`storage-move-${record.id}`}
                  title={record.status === "stored" ? "Move" : "Store again"}
                  variant="secondary"
                  onPress={() =>
                    setPlan({ record, action: record.status === "stored" ? "move" : "store" })
                  }
                />
              )}
              {staff && record.status === "stored" && (
                <Button
                  testID={`storage-release-${record.id}`}
                  title="Sign out"
                  variant="ghost"
                  onPress={() => setPlan({ record, action: "release" })}
                />
              )}
              <Button
                title={history === record.id ? "Hide history" : "Movement history"}
                variant="ghost"
                onPress={() => setHistory(history === record.id ? null : record.id)}
              />
            </Row>
            {history === record.id &&
              (record.history?.length ? (
                [...record.history].reverse().map((event, index) => (
                  <View
                    key={`${event.at}-${index}`}
                    style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 8, gap: 4 }}
                  >
                    <Label>
                      {event.action} · {fmtDate(event.at)}
                    </Label>
                    {event.action === "details" ? (
                      <Body>
                        Allocation:{" "}
                        {event.before?.department ||
                          (event.before?.rig_id
                            ? rigOptionLabel(event.before.rig_number || "Rig")
                            : "Unassigned")}{" "}
                        →{" "}
                        {event.after?.department ||
                          (event.after?.rig_id
                            ? rigOptionLabel(event.after.rig_number || "Rig")
                            : "Unassigned")}
                        . Photos: {event.before?.photos?.length || 0} →{" "}
                        {event.after?.photos?.length || 0}
                      </Body>
                    ) : (
                      <Body>
                        {event.from_bin || "Outside storage"} →{" "}
                        {event.to_bin || `Signed out to ${event.collected_by || "collector"}`}
                      </Body>
                    )}
                    <Body>
                      {event.reason} · {event.by}
                    </Body>
                  </View>
                ))
              ) : (
                <Body>No earlier movement detail was recorded.</Body>
              ))}
          </Card>
        ))
      )}
      {plan && (
        <StorageEditor
          key={`${plan.record?.id || "new"}-${plan.destination || ""}-${plan.action || ""}`}
          plan={plan}
          warehouse={warehouse}
          rigId={plan.record?.rig_id || rigId}
          bins={bins}
          close={() => setPlan(null)}
        />
      )}
    </View>
  )
}
