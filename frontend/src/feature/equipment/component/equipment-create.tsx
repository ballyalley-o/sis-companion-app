import { CatalogueSuggestion } from "component/catalogue-choice"
import { DateField } from "component/date-field"
import { GeneratedCodeField } from "component/generated-code-field"
import { TermEditor } from "component/term-editor"
import { Body, Button, ChipRow, ErrorState, Field, H3, Label, Row, Sheet } from "component/ui"
import { spacing } from "design/theme"
import { DraftControls } from "feature/draft/catalogue"
import { EquipmentLocation } from "feature/equipment/component/equipment-location"
import { KitEditor } from "feature/equipment/component/kit-editor"
import { ProfileOption } from "feature/equipment/component/profile-option"
import { ReferencePhoto } from "feature/equipment/component/reference-photo"
import { SerialField } from "feature/equipment/component/serial-field"
import type { EquipmentCreateModel } from "feature/equipment/hook/use-equipment-create"
import { api } from "lib/api"
import type { useApi } from "lib/hook"
import { View } from "react-native"

type Props = {
  model: EquipmentCreateModel
  focused: boolean
  desktop: boolean
  admin: boolean
  warehouses: string[]
  onManageTypes: () => void
  options: ReturnType<
    typeof useApi<{ type: string[]; asset_status: string[]; maintenance: string[] }>
  >
}
export function EquipmentCreate({
  model,
  focused,
  desktop,
  admin,
  warehouses,
  options,
  onManageTypes,
}: Props) {
  const {
    canClose,
    canSave,
    creating,
    setCreating,
    referencePhotos,
    setReferencePhotos,
    nicknames,
    setNicknames,
    contents,
    setContents,
    photoBusy,
    setPhotoBusy,
    serialBusy,
    setSerialBusy,
    locationPending,
    setLocationPending,
    draft,
    setDraft,
    profile,
    busy,
    save,
  } = model
  return (
    <Sheet
      visible={creating && focused}
      maxWidth={1000}
      header={
        <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <H3>{draft.duplicate_source_id ? "Duplicate equipment" : "Add equipment to register"}</H3>
          <Button
            title="Close"
            icon="close"
            variant="ghost"
            disabled={!canClose}
            onPress={() => setCreating(false)}
          />
        </Row>
      }
      footer={
        <Row style={{ justifyContent: "flex-end" }}>
          <Button
            title={draft.duplicate_source_id ? "Create duplicate equipment" : "Create equipment"}
            loading={busy}
            disabled={!canSave}
            onPress={save}
          />
        </Row>
      }
      onClose={() => {
        if (canClose) setCreating(false)
      }}
    >
      <View style={{ gap: spacing.lg }}>
        <DraftControls
          heading="Equipment details"
          panel
          onDelete={model.deleteDraft}
          onNew={model.newDraft}
          dirty={model.draftDirty}
          drafts={model.drafts}
          current={model.selectedDraft}
          busy={!canClose || model.locationPending || model.draftBusy}
          onImport={model.importDrafts}
          onSave={model.saveDraft}
          onResume={model.resumeDraft}
        >
          {!!draft.duplicate_source_id && (
            <Body>
              Review the new Kit ID, name and generated serial before saving. Photos, assignments,
              loans, registration and service history are not copied. Contents are checklist
              definitions only; saving does not deduct stock.
            </Body>
          )}
          <View
            testID="equipment-create-field-grid"
            style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.lg }}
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
            ).map(([key, label]) => {
              const Input = ["registration_expiry", "next_service_date", "last_serviced"].includes(
                key
              )
                ? DateField
                : Field
              return (
                <View key={key} style={{ width: desktop ? "48%" : "100%", minWidth: 0 }}>
                  {key === "code" ? (
                    <GeneratedCodeField
                      testID="equipment-create-code"
                      label={label}
                      value={draft.code || ""}
                      maxLength={100}
                      onChangeText={(code) => setDraft((current) => ({ ...current, code }))}
                      generateLabel="Generate Kit ID"
                      generationKey={`${draft.name || ""}\n${draft.category || ""}\n${
                        draft.identifier || ""
                      }`}
                      canGenerate={!!draft.name?.trim()}
                      generateCode={async () =>
                        (
                          await api<{ code: string }>(
                            `/equipment-code/generate?name=${encodeURIComponent(
                              draft.name || ""
                            )}&category=${encodeURIComponent(
                              draft.category || ""
                            )}&identifier=${encodeURIComponent(draft.identifier || "")}`
                          )
                        ).code
                      }
                    />
                  ) : (
                    <Input
                      key={key}
                      testID={`equipment-create-${key}`}
                      label={label}
                      value={draft[key] || ""}
                      maxLength={key === "code" ? 100 : 160}
                      onChangeText={(value) =>
                        setDraft((current) => ({ ...current, [key]: value }))
                      }
                    />
                  )}
                  {key === "identifier" && <CatalogueSuggestion kind="identifier" value={draft.identifier || ""} onSelect={identifier => setDraft(current => ({ ...current, identifier }))} />}
                </View>
              )
            })}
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
          <KitEditor warehouse={draft.warehouse_id} items={contents} onChange={setContents} />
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
          {admin && (
            <Button
              testID="equipment-manage-types"
              disabled={busy || photoBusy || serialBusy || locationPending}
              title="Manage equipment types"
              icon="cog-outline"
              variant="ghost"
              onPress={onManageTypes}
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
            options={warehouses.map((value) => ({ value, label: value }))}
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
        </DraftControls>
      </View>
    </Sheet>
  )
}
