import { AssetCode } from "component/asset-code"
import { CatalogueSuggestion } from "component/catalogue-choice"
import { useRef, useState, useCallback, useEffect }     from "react"
import { Modal, ScrollView, View, useWindowDimensions } from "react-native"
import { useSafeAreaInsets }                            from "react-native-safe-area-context"
import { useLocalSearchParams, usePathname, useRouter } from "expo-router"
import { CameraView, useCameraPermissions }             from "expo-camera"
import * as ImagePicker                                 from "expo-image-picker"
import { Image }                                        from "expo-image"
import { useQueryClient }                               from "@tanstack/react-query"
import { warehouseIds, warehouseLabel }                 from "config/warehouse"
import { isRegionalManager, isStaff, useAuth }          from "state/auth"
import { InventoryConversion }                          from "feature/conversion/component/inventory-conversion"
import { ConversionHistory }                            from "feature/conversion/component/conversion-history"
import { HandoverLink }                                 from "feature/equipment/component/handover-link"
import { RecordTable }                                  from "feature/equipment/component/record-table"
import { EquipmentLabelMenu }                           from "feature/equipment/component/equipment-label-menu"
import { EquipmentCreate }                              from "feature/equipment/component/equipment-create"
import { useEquipmentCreate }                           from "feature/equipment/hook/use-equipment-create"
import { EquipmentAllocation }                          from "feature/equipment/component/equipment-allocation"
import { equipmentNicknames }                           from "feature/equipment/model/nickname"
import { EquipmentLocation }                            from "feature/equipment/component/equipment-location"
import { printEquipmentChecklist }                      from "feature/equipment/service/print-checklist"
import { SerialField }                                  from "feature/equipment/component/serial-field"
import { KitEditor }                                    from "feature/equipment/component/kit-editor"
import { ProfileOption }                                from "feature/equipment/component/profile-option"
import {
  kitDraft,
  kitAmount,
  validKit,
  kitPayload,
  equipmentProfile,
  type KitDraft,
} from "feature/equipment/model/setup"
import { AssetSummary } from "feature/equipment/component/asset-summary"
import {
  ReferencePhoto,
  equipmentReferencePaths,
} from "feature/equipment/component/reference-photo"
import { KitCheckRecord }     from "feature/equipment/component/kit-checklist"
import { EquipmentSignature } from "feature/equipment/component/equipment-signature"
import { PATH }               from "route/path"
import { TermEditor }         from "component/term-editor"
import { DateField }          from "component/date-field"
import { DeleteCatalogue }    from "component/delete-catalogue"

import { api, fileUrl, uploadPhoto } from "lib/api"

import { recordDate }      from "lib/type/equipment-handover"
import { fmtDate, useApi } from "lib/hook"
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
  Mono,
  Row,
  StatusPill,
  useToast,
} from "component/ui"
import { makeStyles, radius, spacing, useTheme } from "design/theme"

const demoPhotos: Record<string, number> = {
  "COMP-001": require("../../asset/equipment/comp-001.jpg"),
  "COMP-002": require("../../asset/equipment/comp-002.jpg"),
  "REEL-001": require("../../asset/equipment/reel-001.jpg"),
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  photo: { width: 72, height: 72, borderRadius: radius.sm, backgroundColor: c.surfaceTertiary },
}))

function Photos({ paths }: { paths: string[] }) {
  const s = useStyles()
  if (!paths?.length) return null
  return (
    <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
      {paths.map((p) => (
        <Image key={p} source={{ uri: fileUrl(p) }} style={s.photo} contentFit="cover" />
      ))}
    </Row>
  )
}

export default function EquipmentDetail() {
  const s                                         = useStyles()
  const { width }                                 = useWindowDimensions()
  const desktop                                   = width >= 1000
  const [labelOpen, setLabelOpen]                 = useState(false)
  const [printingChecklist, setPrintingChecklist] = useState(false)
  const { colors }                                = useTheme()
  const insets                                    = useSafeAreaInsets()
  const router                                    = useRouter()
  const toast                                     = useToast()
  const qc                                        = useQueryClient()
  const { user }                                  = useAuth()
  const pathname                                  = usePathname()
  const duplication                               = useEquipmentCreate(user?.warehouse_id || "QLD", {
    refresh: () => qc.invalidateQueries(),
    notify: toast,
    open: (identity) =>
      router.replace({ pathname: PATH.EQUIPMENT_DETAIL, params: { id: identity } }),
  })
  const { id, loan_id, edit } = useLocalSearchParams<{
    id: string
    loan_id?: string
    edit?: string
  }>()
  const focused = pathname === `/equipment/${id}`
  const q = useApi<any>(
    `/equipment/${id}${loan_id ? `?loan_id=${encodeURIComponent(loan_id)}` : ""}`,
  )
  const qr = useApi<any>(
    q.data ? `/qr?payload=${encodeURIComponent(q.data.qr_payload || q.data.code)}` : null,
  )
  const [busy, setBusy]                           = useState(false)
  const [editing, setEditing]                     = useState(false)
  const [kitContents, setKitContents]             = useState<KitDraft[]>([])
  const [name, setName]                           = useState("")
  const [codeReason, setCodeReason] = useState("")
  const [kitId, setKitId]                         = useState("")
  const [serialNumber, setSerialNumber]           = useState("")
  const [equipmentType, setEquipmentType]         = useState("")
  const [makeModel, setMakeModel]                 = useState("")
  const [nicknames, setNicknames]                 = useState<string[]>([])
  const [registry, setRegistry]                   = useState<Record<string, string>>({})
  const [trackRegistration, setTrackRegistration] = useState(false)
  const [trackService, setTrackService]           = useState(false)
  const [generateSerial, setGenerateSerial]       = useState(false)
  const [serialToken, setSerialToken]             = useState("")
  const [serialBusy, setSerialBusy]               = useState(false)
  const [homeBase, setHomeBase]                   = useState("QLD")
  const [locationPending, setLocationPending]     = useState(false)
  const [storageBin, setStorageBin]               = useState("")
  const [registryStatus, setRegistryStatus]       = useState("Available")
  const options                                   = useApi<{
    type: string[]
    status: string[]
    asset_status: string[]
    maintenance: string[]
  }>("/equipment-option")
  const [savingDetails, setSavingDetails] = useState(false)
  const [cameraOpen, setCameraOpen]       = useState(false)
  const [cameraReady, setCameraReady]     = useState(false)
  const [, requestCameraPermission]       = useCameraPermissions()
  const camera                            = useRef<CameraView>(null)
  const e                                 = q.data
  const loan                              = e?.current_loan
  const displayedStatus                   =
    e?.display_status ||
    (e?.status === "checked_out" ? (e.overdue ? "Overdue" : "Signed out") : e?.registry_status)
  const equipmentPhoto = e?.photo_path
    ? { uri: fileUrl(e.photo_path) }
    : e
      ? demoPhotos[e.code]
      : undefined
  const canEdit = Boolean(e && !e.archived && user?.role === "admin")
  const canAddPhoto =
    canEdit ||
    (!e?.archived &&
      !equipmentPhoto &&
      isRegionalManager(user) &&
      user.warehouse_id === e?.warehouse_id)

  const beginEdit = useCallback(() => {
    setRegistry({
      registration_number  : e.registration_number || "",
      storage_location_text: e.storage_location_text || "",
      last_serviced        : e.last_serviced || "",
      identifier           : e.identifier || "",
      registration_expiry  : e.registration_expiry || "",
      next_service_date    : e.next_service_date || "",
      maintenance_status   : e.maintenance_status || "",
      asset_status         : e.asset_status || "Active",
    })
    setConfirmedAttachment("")
    setConfirmedDetach("")
    setKitContents(kitDraft(e))
    setNicknames(equipmentNicknames(e))
    const profile = equipmentProfile(e)
    setTrackRegistration(profile.registration)
    setTrackService(profile.service)
    setGenerateSerial(false)
    setCodeReason("")
    setKitId(e.code)
    setName(e.name)
    setSerialNumber(e.serial_number || "")
    setEquipmentType(e.equipment_type || e.category || "")
    setMakeModel(e.make_model || [e.make, e.model].filter(Boolean).join(" / "))
    setHomeBase(e.warehouse_id)
    setStorageBin(e.home_bin_id || "")
    setRegistryStatus(
      loan
        ? displayedStatus
        : e.registry_status || (e.status === "available" ? "Available" : "Needs inspection"),
    )
    setEditing(true)
    setSerialToken("")
  }, [e, displayedStatus, loan])
  const editOpened = useRef<string | null>(null)
  useEffect(() => {
    if (edit === "1" && canEdit && editOpened.current !== id) {
      editOpened.current = id
      beginEdit()
      router.setParams({ edit: undefined })
    }
  }, [edit, canEdit, id, beginEdit, router])

  const [confirmedAttachment, setConfirmedAttachment] = useState("")
  const addedAttachments = kitContents.filter(item => (item.permanent || item.removable) &&
    !e?.kit_items?.some((old: KitDraft) => (old.permanent || old.removable) && old.equipment_id === item.equipment_id))
  const attachmentKey = loan && addedAttachments.length ? JSON.stringify([loan.id, ...addedAttachments.map(item => item.equipment_id)]) : ""
  const removedAttachments = (e?.kit_items || []).filter((old: KitDraft) => (old.permanent || old.removable) &&
    !kitContents.some(item => (item.permanent || item.removable) && item.equipment_id === old.equipment_id))
  const detachKey = JSON.stringify(removedAttachments.map((item: KitDraft) => item.equipment_id))
  const [confirmedDetach, setConfirmedDetach] = useState("")
  async function saveDetails() {
    if (removedAttachments.length && confirmedDetach !== detachKey) {
      toast(loan ? "Return this kit before detaching equipment" : "Confirm the equipment to detach", "error")
      return
    }
    if (attachmentKey && confirmedAttachment !== attachmentKey) {
      toast("Confirm that the new attachments are with the current holder", "error")
      return
    }
    if (
      !name.trim() ||
      !kitId.trim() ||
      !validKit(kitContents) ||
      savingDetails ||
      serialBusy ||
      locationPending
    )
      return
    setSavingDetails(true)
    try {
      await api(`/equipment/${id}/registry`, {
        method: "PATCH",
        body: {
          ...registry,
          nicknames,
          kit_items             : kitPayload(kitContents),
          ...(attachmentKey ? {confirmed_attachment_loan: loan.id} : {}),
          ...(removedAttachments.length ? {confirmed_detach: removedAttachments.map((item: KitDraft) => item.equipment_id)} : {}),
          track_registration    : trackRegistration,
          track_service         : trackService,
          generate_serial       : generateSerial,
          serial_reference_token: serialToken || null,
          code                  : kitId.trim().toUpperCase(),
          expected_code         : e.code,
          code_reason           : codeReason.trim(),
          name                  : name.trim(),
          serial_number         : serialNumber.trim(),
          equipment_type        : equipmentType,
          make_model            : makeModel.trim(),
          warehouse_id          : homeBase,
          home_bin_id           : storageBin || null,
          registry_status       : registryStatus,
        },
      })
      await qc.invalidateQueries()
      setEditing(false)
      toast("Equipment details saved")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save details", "error")
    } finally {
      setSavingDetails(false)
    }
  }

  async function savePhoto(uri: string) {
    const path = await uploadPhoto(uri)
    await api(`/equipment/${id}/photo`, { method: "PUT", body: { path } })
    await qc.invalidateQueries()
    toast("Equipment photo saved")
  }

  async function pickPhoto() {
    try {
      // Launch directly from the button so browsers allow the file picker.
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.75,
      })
      if (result.canceled) return
      setBusy(true)
      await savePhoto(result.assets[0].uri)
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not upload photo", "error")
    } finally {
      setBusy(false)
    }
  }

  async function openCamera() {
    try {
      const permission = await requestCameraPermission()
      if (!permission.granted) {
        toast("Allow camera access or use Upload photo", "error")
        return
      }
      setCameraReady(false)
      setCameraOpen(true)
    } catch {
      toast("Camera unavailable. Use Upload photo instead.", "error")
    }
  }

  async function capturePhoto() {
    if (!camera.current || !cameraReady || busy) return
    setBusy(true)
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.75 })
      if (!photo) throw new Error("No photo captured")
      setCameraOpen(false)
      await savePhoto(photo.uri)
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not capture photo", "error")
    } finally {
      setBusy(false)
    }
  }

  const markAvailable = async () => {
    try {
      await api(`/equipment/${id}/available`, { method: "POST" })
      toast("Marked available")
      qc.invalidateQueries()
    } catch (err: any) {
      toast(err.message, "error")
    }
  }

  return (
    <View style={s.root} testID="equipment-detail-screen">
      <EquipmentLabelMenu
        asset={labelOpen ? q.data || null : null}
        onClose={() => setLabelOpen(false)}
      />
      <Modal visible={cameraOpen} onRequestClose={() => setCameraOpen(false)}>
        <View
          style={{
            flex: 1,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            backgroundColor: colors.surface,
          }}
        >
          <CameraView
            ref={camera}
            facing="back"
            style={{ flex: 1 }}
            onCameraReady={() => setCameraReady(true)}
            onMountError={() => {
              setCameraOpen(false)
              toast("Camera unavailable. Use Upload photo instead.", "error")
            }}
          />
          <Row style={{ padding: spacing.md, gap: spacing.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setCameraOpen(false)} />
            <Button
              title="Capture photo"
              disabled={!cameraReady}
              loading={busy}
              onPress={capturePhoto}
            />
          </Row>
        </View>
      </Modal>
      <Header title={e?.code || "Equipment"} subtitle={e?.name} />
      {q.isLoading ? (
        <Loading text="Loading equipment details…" />
      ) : q.isError ? (
        <ErrorState message={(q.error as Error).message} onRetry={q.refetch} />
      ) : (
        e && (
          <ScrollView
            contentContainerStyle={{
              padding: desktop ? spacing.xl : spacing.md,
              maxWidth: 1280,
              width: "100%",
              alignSelf: "center",
              gap: spacing.md,
              paddingBottom: insets.bottom + spacing.xl,
            }}
          >
            <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
              {canEdit && !editing && (
                <Button title="Edit equipment" icon="pencil" disabled={busy} onPress={beginEdit} />
              )}
              {isStaff(user) && !e.archived && (
                <Button
                  testID="equipment-duplicate"
                  title="Duplicate equipment"
                  icon="content-copy"
                  variant="secondary"
                  disabled={editing || busy || duplication.duplicating}
                  loading={duplication.duplicating}
                  onPress={() => {
                    void duplication.duplicate(e.id)
                  }}
                />
              )}
              <Button
                testID="equipment-print-label"
                title="Print equipment label"
                icon="printer"
                variant="secondary"
                loading={false}
                disabled={editing}
                onPress={() => setLabelOpen(true)}
              />
              <Button
                testID="equipment-print-checklist"
                title="Print contents checklist"
                icon="clipboard-check-outline"
                variant="secondary"
                loading={printingChecklist}
                disabled={editing || printingChecklist}
                onPress={async () => {
                  setPrintingChecklist(true)
                  try {
                    await printEquipmentChecklist(e)
                  } catch (error) {
                    toast(
                      error instanceof Error ? error.message : "Could not print checklist",
                      "error",
                    )
                  } finally {
                    setPrintingChecklist(false)
                  }
                }}
              />
              <Button
                testID="equipment-map-button"
                title="View location"
                icon="map-marker"
                variant="ghost"
                onPress={() =>
                  router.push({
                    pathname: PATH.WAREHOUSE_MAP,
                    params: { equipment_id: e.id, wh: e.warehouse_id },
                  })
                }
              />
            </Row>
            <View
              style={{ gap: spacing.sm, alignItems: desktop ? "flex-start" : "stretch" }}
              testID="equipment-loan-action"
            >
              {e.attached_to && <Button title={`Attached to ${e.attached_to.code} · Open parent`} variant="secondary"
                onPress={() => router.push({pathname: PATH.EQUIPMENT_DETAIL, params:{id:e.attached_to.id}})} />}
              {!e.attached_to && e.status === "available" && (
                <Button
                  testID="equipment-checkout-button"
                  title="Sign out"
                  icon="account-arrow-right"
                  onPress={() =>
                    router.push({
                      pathname: PATH.EQUIPMENT_ACTION,
                      params: { id: e.id, mode: "checkout" },
                    })
                  }
                />
              )}
              {(!e.attached_to || e.attached_to.removable) && e.status === "checked_out" && (
                <Button
                  testID="equipment-return-button"
                  title="Sign back in"
                  icon="keyboard-return"
                  variant="success"
                  onPress={() =>
                    router.push({
                      pathname: PATH.EQUIPMENT_ACTION,
                      params: { id: e.id, mode: "return" },
                    })
                  }
                />
              )}
              {e.status === "maintenance" && (e.asset_status || "Active") === "Active" && (
                <Card style={{ gap: spacing.md }}>
                  <Body>
                    This kit is held out of service. Check its condition and records before making
                    it available.
                  </Body>
                  {isStaff(user) && (
                    <Button
                      testID="equipment-mark-available"
                      title="Mark available"
                      icon="wrench-check"
                      onPress={markAvailable}
                    />
                  )}
                </Card>
              )}
            </View>
            <AssetSummary
              asset={e}
              desktop={desktop}
              status={displayedStatus}
              qr={qr.data?.data_uri}
            />
            <EquipmentAllocation asset={e} />
            {!e.archived && (
              <InventoryConversion
                kind="equipment"
                item={e}
                warehouse={e.warehouse_id}
                disabled={editing || busy}
              />
            )}
            <ConversionHistory kind="equipment" id={e.id} />
            <View
              testID="equipment-media-grid"
              style={{
                flexDirection: desktop && !editing ? "row" : "column",
                flexShrink: 0,
                gap: spacing.md,
              }}
            >
              <Card
                style={{
                  width: desktop && !editing ? 320 : "100%",
                  flexShrink: 0,
                  gap: spacing.md,
                }}
              >
                <H3>{editing ? "Edit equipment" : "Equipment photo"}</H3>
                {equipmentPhoto ? (
                  <Image
                    source={equipmentPhoto}
                    accessibilityLabel={e.name + " equipment photo"}
                    style={{
                      width: "100%",
                      maxWidth: desktop ? 280 : 360,
                      aspectRatio: 1.25,
                      borderRadius: radius.sm,
                    }}
                    contentFit="contain"
                  />
                ) : (
                  <Label>No equipment photo yet</Label>
                )}
                {canAddPhoto && !canEdit && (
                  <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
                    <Button
                      title={equipmentPhoto ? "Change photo" : "Upload photo"}
                      icon="image-plus"
                      loading={busy}
                      onPress={pickPhoto}
                    />
                    <Button
                      title="Take cover photo"
                      icon="camera"
                      disabled={busy}
                      onPress={openCamera}
                    />
                  </Row>
                )}
                {canEdit && editing && (
                    <View style={{ gap: spacing.sm }}>
                      {(
                        [
                          ["identifier", "Identifier (optional)"],
                          ...(trackRegistration
                            ? [
                                ["registration_number", "Registration no."],
                                ["registration_expiry", "Rego expiry (YYYY-MM-DD)"],
                              ]
                            : []),
                          ...(trackService
                            ? [
                                ["next_service_date", "Next service (YYYY-MM-DD)"],
                                ["last_serviced", "Last serviced (YYYY-MM-DD)"],
                              ]
                            : []),
                        ] as const
                      ).map(([key, label]) => {
                        const Input = [
                          "registration_expiry",
                          "next_service_date",
                          "last_serviced",
                        ].includes(key)
                          ? DateField
                          : Field
                        return (
                          <View key={key}>
                          <Input
                            label={label}
                            value={registry[key] || ""}
                            onChangeText={(value) =>
                              setRegistry((current) => ({ ...current, [key]: value }))
                            }
                            maxLength={key === "nickname" ? 80 : key === "last_serviced" ? 10 : 100}
                          />
                          {key === "identifier" && <CatalogueSuggestion kind="identifier" value={registry.identifier || ""} onSelect={identifier => setRegistry(current => ({ ...current, identifier }))} />}
                          </View>
                        )
                      })}
                      <TermEditor
                        label="Equipment nicknames"
                        values={nicknames}
                        onChange={setNicknames}
                        disabled={savingDetails}
                      />
                      <Button
                        title="Manage equipment types"
                        disabled={savingDetails || serialBusy || locationPending}
                        variant="ghost"
                        icon="cog-outline"
                        onPress={() =>
                          router.push({ pathname: PATH.SETTING, params: { section: "equipment" } })
                        }
                      />
                      <ProfileOption
                        registration={trackRegistration}
                        service={trackService}
                        onRegistration={setTrackRegistration}
                        onService={setTrackService}
                      />
                      {trackService && (
                        <>
                          <Label>Maintenance status</Label>
                          <ChipRow
                            testIDPrefix="asset-edit-maintenance"
                            value={registry.maintenance_status || ""}
                            onChange={(maintenance_status) =>
                              setRegistry((current) => ({ ...current, maintenance_status }))
                            }
                            options={[
                              { value: "", label: "Not recorded" },
                              ...(options.data?.maintenance || []).map((value) => ({
                                value,
                                label: value,
                              })),
                            ]}
                          />
                        </>
                      )}
                      <Label>Equipment status</Label>
                      {loan ? (
                        <Body>
                          {registry.asset_status || "Active"} — return the kit before changing
                          equipment status.
                        </Body>
                      ) : (
                        <ChipRow
                          testIDPrefix="registry-asset-status"
                          value={registry.asset_status || "Active"}
                          onChange={(asset_status) =>
                            setRegistry((current) => ({ ...current, asset_status }))
                          }
                          options={(options.data?.asset_status || ["Active", "Inactive"]).map(
                            (value) => ({ value, label: warehouseLabel(value) }),
                          )}
                        />
                      )}
                      <KitEditor parentId={e.id}
                        warehouse={registry.warehouse_id || e.warehouse_id}
                        items={kitContents}
                        onChange={setKitContents}
                      />
                      {!!removedAttachments.length && <Card>
                        <Body>Detach from {e.code} on save · {removedAttachments.map((item: KitDraft) => item.name).join(", ")}</Body>
                        {loan ? <Body>Return this kit before detaching equipment.</Body> :
                          <Button title={confirmedDetach === detachKey ? "Detachment confirmed · Undo" : "Confirm detachment"}
                            onPress={() => setConfirmedDetach(confirmedDetach === detachKey ? "" : detachKey)} />}
                      </Card>}
                      {!!attachmentKey && <Card>
                        <Body>Already signed out to {loan.driller_name}. Saving will sign out {addedAttachments.map(item => item.name).join(", ")} to this holder now without a new signature.</Body>
                        <Button title={confirmedAttachment === attachmentKey ? "Confirmed · Undo" : "Confirm physically with holder"}
                          onPress={() => setConfirmedAttachment(confirmedAttachment === attachmentKey ? "" : attachmentKey)} />
                      </Card>}
                      <AssetCode name={name} category={equipmentType} identifier={registry.identifier}
                        value={kitId} onChangeText={setKitId} />
                      {kitId.trim().toUpperCase() !== e.code && <Field label="Reason for changing Kit ID" value={codeReason} onChangeText={setCodeReason} maxLength={240} />}
                      <Body style={{ fontSize: 12 }}>
                        Changing the Kit ID updates its QR code. Reprint and replace the old QR
                        labels.
                      </Body>
                      <Field
                        label="Equipment name"
                        value={name}
                        onChangeText={setName}
                        maxLength={160}
                      />
                      <SerialField
                        testID="equipment-edit-serial"
                        value={serialNumber}
                        generated={generateSerial}
                        onBusyChange={setSerialBusy}
                        onChange={(value) => {
                          setSerialNumber(value)
                          setGenerateSerial(false)
                          setSerialToken("")
                        }}
                        onGenerated={(value, token) => {
                          setSerialNumber(value)
                          setGenerateSerial(true)
                          setSerialToken(token)
                        }}
                      />
                      <Field
                        label="Make/model"
                        value={makeModel}
                        onChangeText={setMakeModel}
                        maxLength={160}
                      />
                      <Label>Equipment type</Label>
                      {options.isError ? (
                        <ErrorState message={options.error.message} onRetry={options.refetch} />
                      ) : (
                        <ChipRow
                          testIDPrefix="registry-type"
                          value={equipmentType}
                          onChange={setEquipmentType}
                          options={(options.data?.type || []).map((value) => ({
                            value,
                            label: value,
                          }))}
                        />
                      )}
                      <Label>Loan availability</Label>
                      {loan ? (
                        <Body>
                          {displayedStatus} — return the kit before changing status or home
                          location.
                        </Body>
                      ) : (
                        <ChipRow
                          testIDPrefix="registry-status"
                          value={registryStatus}
                          onChange={setRegistryStatus}
                          options={(options.data?.status || [])
                            .filter((value) => !["Signed out", "Overdue"].includes(value))
                            .map((value) => ({ value, label: warehouseLabel(value) }))}
                        />
                      )}
                      <Label>Home base</Label>
                      {loan ? (
                        <Body>{homeBase}</Body>
                      ) : (
                        <ChipRow
                          testIDPrefix="registry-home"
                          value={homeBase}
                          onChange={(value) => {
                            setHomeBase(value)
                            setStorageBin("")
                            setRegistry((current) => ({ ...current, storage_location_text: "" }))
                          }}
                          options={warehouseIds.map((value) => ({
                            value,
                            label: warehouseLabel(value),
                          }))}
                        />
                      )}
                      {!loan && (
                        <EquipmentLocation
                          key={homeBase}
                          warehouse={homeBase}
                          onPendingChange={setLocationPending}
                          binId={storageBin}
                          text={registry.storage_location_text || ""}
                          onChange={(bin, text) => {
                            setStorageBin(bin)
                            setRegistry((current) => ({ ...current, storage_location_text: text }))
                          }}
                        />
                      )}
                      <Body>
                        Active equipment with Available loan eligibility can be signed out.
                        Permanent assignments display Allocated instead of general availability.
                        Signed out and Overdue are automatic; signing out does not change the
                        allocation.
                      </Body>
                      <Row style={{ gap: spacing.sm, flexWrap: "wrap" }}>
                        <Button
                          title="Save details"
                          loading={savingDetails}
                          disabled={
                            !name.trim() ||
                            !kitId.trim() ||
                            !validKit(kitContents) ||
                            serialBusy ||
                            locationPending ||
                            !equipmentType
                          }
                          onPress={saveDetails}
                        />
                        <Button
                          title="Cancel"
                          variant="ghost"
                          disabled={savingDetails}
                          onPress={() => setEditing(false)}
                        />
                      </Row>
                    </View>
                  )}
              </Card>

              <View
                style={{
                  flex: desktop && !editing ? 1 : undefined,
                  flexShrink: 0,
                  minWidth: 0,
                  flexDirection: desktop && editing ? "row" : "column",
                  gap: spacing.md,
                  alignItems: "stretch",
                }}
              >
                <Card
                  style={{
                    flex: desktop && editing ? 1 : undefined,
                    flexShrink: 0,
                    minWidth: 0,
                    gap: spacing.sm,
                  }}
                >
                  <ReferencePhoto
                    paths={equipmentReferencePaths(e)}
                    onChange={
                      canEdit
                        ? async (paths) => {
                            await api(`/equipment/${id}/reference-photos`, {
                              method: "PUT",
                              body: { paths, expected_paths: equipmentReferencePaths(e) },
                            })
                            await qc.invalidateQueries()
                            toast("Reference photos updated")
                          }
                        : undefined
                    }
                  />
                </Card>
                {!!e.kit_contents?.length && (
                  <Card
                    testID="equipment-expected-contents"
                    style={{
                      flex: desktop && editing ? 1 : undefined,
                      flexShrink: 0,
                      minWidth: 0,
                      gap: spacing.sm,
                    }}
                  >
                    <H3>Expected kit contents</H3>
                    {(
                      e.kit_items || e.kit_contents.map((name: string) => ({ name, quantity: 1 }))
                    ).map(
                      (item: {
                        name: string
                        quantity: number
                        quantity_mode?: "quantity" | "measurement"
                        measurement_value?: number
                        measurement_unit?: "m" | "cm" | "mm" | "in" | "ft"
                        register_state?: "present" | "unchecked"
                        missing_quantity?: number
                        missing_note?: string
                      }) => (
                        <Body key={item.name}>
                          • {item.name}
                          {" — "}
                          {kitAmount(item, item.quantity)}{"removable" in item && item.removable ? " · Attached until return" : "permanent" in item && item.permanent ? " · Attached" : ""}
                          {!item.missing_quantity && item.register_state === "unchecked" && " · Unchecked"}
                          {item.missing_quantity
                            ? ` — ${kitAmount(item, item.missing_quantity)} missing: ${item.missing_note || "Review required"}`
                            : ""}
                        </Body>
                      ),
                    )}
                  </Card>
                )}
              </View>
            </View>
            {loan && (
              <Card
                style={{
                  gap: spacing.sm,
                  borderColor: e.overdue ? colors.error : colors.warning,
                  borderWidth: 2,
                }}
                testID="equipment-current-loan"
              >
                <Label>
                  {loan.tracking_import
                    ? "Recorded with rig — imported tracking"
                    : "Currently signed out"}
                </Label>
                <H3>
                  {loan.driller_name} · {loan.rig_number}
                </H3>
                <Body>
                  Out {fmtDate(loan.checkout_at)} · due{" "}
                  {loan.due_at ? fmtDate(loan.due_at) : "Indefinite"}
                </Body>
                {loan.handover_mode === "admin_quick" ? (
                  <Body>
                    Admin confirmation · no collector signature · condition and contents not checked
                    / to be determined.
                  </Body>
                ) : loan.tracking_import ? (
                  <Body>
                    Last confirmed condition: {loan.confirmed_condition || "Not checked"}. Original
                    collection time and signature were not supplied.
                  </Body>
                ) : (
                  <Row>
                    <Label>Condition out</Label>
                    <StatusPill
                      status={loan.checkout_condition || "cancelled"}
                      label={loan.checkout_condition ? undefined : "Not recorded"}
                    />
                  </Row>
                )}
                <KitCheckRecord items={loan.checkout_kit_checklist} />
                {!!loan.checkout_missing_items_damage && (
                  <Body>Missing items at sign-out: {loan.checkout_missing_items_damage}</Body>
                )}
                {!!loan.checkout_notes && <Body>{loan.checkout_notes}</Body>}
                <Photos paths={loan.checkout_photos} />
                {!!loan.collector_signature?.length && (
                  <EquipmentSignature value={loan.collector_signature} />
                )}
              </Card>
            )}

            <H3>Handover log</H3>
            {!e.handovers?.length && <Body>No handover recorded yet.</Body>}
            {!!e.handovers?.length && (
              <RecordTable
                rows={e.handovers}
                rowKey={(record: any) => record.id}
                maxHeight={360}
                columns={[
                  {
                    label: "Record",
                    width: 110,
                    render: (record: any) => <HandoverLink record={record} />,
                  },
                  {
                    label: "Action",
                    width: 170,
                    render: (record: any) => (
                      <Body numberOfLines={2} style={{ fontSize: 13 }}>
                        {record.action}
                      </Body>
                    ),
                  },
                  {
                    label: "Event time",
                    width: 180,
                    render: (record: any) => (
                      <Body style={{ fontSize: 13 }}>{recordDate(record.event_time)}</Body>
                    ),
                  },
                  {
                    label: "Recorded by",
                    width: 160,
                    render: (record: any) => (
                      <Body numberOfLines={2} style={{ fontSize: 13 }}>
                        {record.recorded_by || record.handed_over_by || "—"}
                      </Body>
                    ),
                  },
                  {
                    label: "Received by",
                    width: 160,
                    render: (record: any) => (
                      <Body numberOfLines={2} style={{ fontSize: 13 }}>
                        {record.received_by || "—"}
                      </Body>
                    ),
                  },
                ]}
              />
            )}
            <H3>Loan history</H3>
            {e.history.length === 0 && <Body>No borrowing history yet.</Body>}
            {e.history.map((h: any) => (
              <Card
                key={h.id}
                testID={`equipment-history-${h.id}`}
                style={{
                  gap: spacing.xs,
                  ...(h.id === loan_id ? { borderColor: colors.brandPrimary, borderWidth: 2 } : {}),
                }}
              >
                {h.id === loan_id && <Label>Selected handover record</Label>}
                <Row style={{ justifyContent: "space-between" }}>
                  <Mono>{h.driller_name}</Mono>
                  <StatusPill
                    status={
                      h.status === "out" && h.due_at && h.due_at < new Date().toISOString()
                        ? "overdue"
                        : h.status
                    }
                  />
                </Row>
                <Body>Rig {h.rig_number}</Body>
                {h.tracking_import ? (
                  <Body>Imported confirmed tracking · collection date/signature not supplied</Body>
                ) : (
                  <Row>
                    <Label>Out {fmtDate(h.checkout_at)}</Label>
                    <StatusPill
                      status={h.checkout_condition || "cancelled"}
                      label={h.checkout_condition ? undefined : "Not recorded"}
                    />
                  </Row>
                )}
                {h.return_at && (
                  <Row>
                    <Label>In {fmtDate(h.return_at)}</Label>
                    <StatusPill status={h.return_condition} />
                  </Row>
                )}
                {!!h.return_notes && <Body>{h.return_notes}</Body>}
                <KitCheckRecord items={h.checkout_kit_checklist} />
                <KitCheckRecord items={h.return_kit_checklist} returning />
                {!!h.return_missing_items_damage && (
                  <Body>Missing items on return: {h.return_missing_items_damage}</Body>
                )}
                {!!h.checkout_stock_takes?.length && (
                  <View style={{ gap: spacing.sm }}>
                    <Label>Stock taken at sign-out</Label>
                    {h.checkout_stock_takes.map(
                      (item: {
                        name: string
                        bin_code: string
                        quantity: number
                        unit: string
                      }) => (
                        <Body key={item.name}>
                          {item.name} · {item.quantity} {item.unit} from {item.bin_code}
                        </Body>
                      ),
                    )}
                  </View>
                )}
                {!!h.checkout_missing_items_damage && (
                  <Body>Missing items at sign-out: {h.checkout_missing_items_damage}</Body>
                )}
                <Photos paths={[...(h.checkout_photos || []), ...(h.return_photos || [])]} />
                {h.collector_signature ? (
                  <EquipmentSignature value={h.collector_signature} />
                ) : (
                  <Label>No collector signature recorded</Label>
                )}
              </Card>
            ))}
            {canEdit && (
              <DeleteCatalogue
                kind="equipment"
                id={e.id}
                name={e.name}
                onDeleted={() => router.replace(PATH.TAB_EQUIPMENT)}
              />
            )}
          </ScrollView>
        )
      )}
      <EquipmentCreate
        model={duplication}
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
