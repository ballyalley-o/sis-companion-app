import { View } from "react-native"
import { BinEditor } from "feature/warehouse/component/bin-editor"
import { rigOptionLabel } from "feature/rig/model/label"
import { ReferencePhoto } from "feature/equipment/component/reference-photo"
import { StorageAssignment } from "feature/storage/component/storage-assignment"
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import {
  Body,
  Button,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Label,
  Loading,
  Sheet,
  useToast,
} from "component/ui"
import { TermEditor } from "component/term-editor"
import { BinNickname } from "feature/warehouse/component/bin-nickname"
import { useAuth } from "state/auth"
import { suggestBin } from "lib/tool/bin-search"
import type { StorageBin, StoragePlan } from "feature/storage/model/type"
export function StorageEditor({
  plan,
  warehouse,
  rigId,
  bins,
  close,
}: {
  plan: StoragePlan
  warehouse: string
  rigId?: string
  bins: {
    data?: StorageBin[]
    isLoading: boolean
    isError: boolean
    error: Error | null
    refetch: () => unknown
  }
  close: () => void
}) {
  const { user } = useAuth(),
    query = useQueryClient(),
    toast = useToast()
  const record = plan.record
  const [settings, setSettings] = useState<StorageBin | null>(null)
  const [reference, setReference] = useState("")
  const [description, setDescription] = useState("")
  const [nicknames, setNicknames] = useState<string[]>([])
  const [kind, setKind] = useState("pallet")
  const [destination, setDestination] = useState(plan.destination || "")
  const [search, setSearch] = useState("")
  const [reason, setReason] = useState("")
  const [collector, setCollector] = useState("")
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const action = record ? plan.action || (record.status === "stored" ? "move" : "store") : "store"
  const edit = action === "edit"
  const details = !record || edit
  const [allocation, setAllocation] = useState({
    rig_id: record?.rig_id || rigId || null,
    department: record?.department || null,
  })
  const [photos, setPhotos] = useState<string[]>(record?.photos || [])
  const [photoBusy, setPhotoBusy] = useState(false)
  const [allocationLabel, setAllocationLabel] = useState(
    record?.department || (record?.rig_number ? rigOptionLabel(record.rig_number) : "Unassigned"),
  )
  const [assignmentValid, setAssignmentValid] = useState(true)
  const release = action === "release"
  const target = bins.data?.find((bin) => bin.id === destination && bin.active !== false)
  const matches = suggestBin(
    (bins.data || []).filter((bin) => bin.id !== record?.bin_id),
    search,
  )
  const invalid =
    photoBusy ||
    (details && !assignmentValid) ||
    (!edit &&
      !release &&
      (target?.content_count || 0) >
        (target?.allow_multiple_storage ? target?.pallet_count || 0 : 0)) ||
    (record
      ? reason.trim().length < 3 || (!edit && !release && !target) || (release && !collector.trim())
      : !reference.trim() || !target)
  const save = async () => {
    if (busy || invalid) return
    setBusy(true)
    try {
      await api(record ? `/storage/${record.id}${edit ? "" : "/move"}` : "/storage", {
        method: edit ? "PUT" : "POST",
        body: edit
          ? { ...allocation, photos, expected_version: record?.version || 0, reason, confirm: true }
          : record
            ? {
                action,
                bin_id: release ? null : destination,
                expected_version: record.version || 0,
                reason,
                collected_by: release ? collector : "",
                confirm: true,
              }
            : {
                warehouse_id: warehouse,
                ...allocation,
                photos,
                reference,
                description,
                nicknames,
                storage_kind: kind,
                bin_id: destination,
                confirm: true,
              },
      })
      await query.invalidateQueries()
      toast(
        edit
          ? "Storage photos and allocation updated"
          : release
            ? "Storage signed out; its bin is now free"
            : "Storage location saved",
      )
      close()
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save storage", "error")
      void bins.refetch()
      void query.invalidateQueries()
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Sheet
        visible={!settings}
        onClose={() => {
          if (!busy && !photoBusy) close()
        }}
        testID="storage-editor"
      >
        <H3>
          {review
            ? "Confirm storage change"
            : record
              ? `${edit ? "Edit photos / allocation" : release ? "Sign out" : "Move / store"} ${record.reference}`
              : "Add storage"}
        </H3>
        {review ? (
          <>
            <Body>{record?.reference || reference}</Body>
            <Body>From: {record?.status === "stored" ? record.bin_code : "Not stored"}</Body>
            <Body>
              To:{" "}
              {edit
                ? record?.bin_code || "Signed out"
                : release
                  ? `Signed out to ${collector}`
                  : target?.code}
            </Body>
            {details && (
              <Body>
                Allocation: {allocationLabel} · {photos.length} photo(s)
              </Body>
            )}
            <Body>{record ? reason : description || "No contents list required"}</Body>
            <Body>
              {edit
                ? "Allocation and photo access are checked when you confirm."
                : "The destination is checked again when you confirm."}{" "}
              Stock quantities are unchanged.
            </Body>
            <Button
              testID="storage-confirm"
              title={release ? "Confirm sign out" : "Confirm storage change"}
              loading={busy}
              onPress={save}
            />
            <Button
              title="Back to review"
              variant="ghost"
              disabled={busy}
              onPress={() => setReview(false)}
            />
          </>
        ) : (
          <>
            {!record && (
              <>
                <Field
                  testID="storage-reference"
                  label="Pallet / storage reference"
                  placeholder="e.g. R21-TOOLS-01"
                  value={reference}
                  onChangeText={setReference}
                  maxLength={80}
                />
                <ChipRow
                  testIDPrefix="storage-kind"
                  value={kind}
                  onChange={setKind}
                  options={["pallet", "stillage", "tool", "equipment", "other"].map((value) => ({
                    value,
                    label: value,
                  }))}
                />
                <Field
                  label="Contents note (optional)"
                  value={description}
                  onChangeText={setDescription}
                  maxLength={1000}
                  multiline
                />
                <TermEditor
                  label="Storage nicknames (optional)"
                  values={nicknames}
                  onChange={setNicknames}
                />
              </>
            )}
            {details && (
              <>
                <StorageAssignment
                  warehouse={warehouse}
                  value={allocation}
                  onChange={setAllocation}
                  onLabelChange={setAllocationLabel}
                  onValidChange={setAssignmentValid}
                />
                <ReferencePhoto
                  purpose="storage"
                  paths={photos}
                  onChange={setPhotos}
                  onBusyChange={setPhotoBusy}
                  disabled={busy}
                />
              </>
            )}
            {!edit && !release && (
              <>
                <Label>Destination: {target?.code || "Choose a clear bin"}</Label>
                <Field
                  testID="storage-bin-search"
                  label="Find storage location"
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Code or nickname"
                />
                {bins.isLoading ? (
                  <Loading />
                ) : bins.isError ? (
                  <ErrorState
                    message={bins.error?.message || "Could not load bins"}
                    onRetry={bins.refetch}
                  />
                ) : (
                  matches.slice(0, 12).map((bin) => (
                    <View key={bin.id} style={{ gap: 4 }}>
                      <Button
                        key={bin.id}
                        testID={`storage-destination-${bin.id}`}
                        title={`${bin.code}${bin.name ? ` · ${bin.name}` : ""}${(bin.content_count || 0) > 0 ? (bin.allow_multiple_storage ? " · shared storage" : " · occupied") : ""}`}
                        disabled={
                          (bin.content_count || 0) >
                          (bin.allow_multiple_storage ? bin.pallet_count || 0 : 0)
                        }
                        variant={destination === bin.id ? "primary" : "secondary"}
                        onPress={() => setDestination(bin.id)}
                      />
                      {user?.role === "admin" && (
                        <Button
                          compact
                          variant="ghost"
                          title={`Storage settings · ${bin.allow_multiple_storage ? "Multiple allowed" : "Single storage"}`}
                          testID={`storage-bin-settings-${bin.id}`}
                          disabled={busy || photoBusy}
                          onPress={() => setSettings(bin)}
                        />
                      )}
                    </View>
                  ))
                )}
                {target && user?.role === "admin" && <BinNickname bin={target} />}
              </>
            )}
            {record && (
              <Field
                testID="storage-reason"
                label="Reason / movement note"
                value={reason}
                onChangeText={setReason}
                maxLength={500}
                multiline
              />
            )}
            {release && (
              <Field
                testID="storage-collector"
                label="Collected by"
                value={collector}
                onChangeText={setCollector}
                maxLength={100}
              />
            )}
            <Body>Changes stay in this draft until Save and confirmation.</Body>
            <Button
              testID="storage-save"
              title="Save and review"
              disabled={Boolean(invalid)}
              onPress={() => setReview(true)}
            />
          </>
        )}
        <Button title="Cancel" variant="ghost" disabled={busy || photoBusy} onPress={close} />
      </Sheet>
      {settings && user?.role === "admin" && (
        <BinEditor
          key={settings.id}
          bin={settings}
          close={() => {
            setSettings(null)
            void bins.refetch()
          }}
        />
      )}
    </>
  )
}
