import { KitHandover } from "feature/equipment/component/kit-handover"
import { StockTake } from "feature/equipment/component/stock-take"
import { stockTakePayload, type StockTakeDraft } from "feature/equipment/model/stock-take"
import { kitAmount, type KitContent } from "feature/equipment/model/setup"
import {
  ReferencePhoto,
  equipmentReferencePaths,
} from "feature/equipment/component/reference-photo"
import { KitChecklist, KitItem } from "feature/equipment/component/kit-checklist"
import { useMemo, useState } from "react"
import { Linking, Pressable, View } from "react-native"
import { Image } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import { PATH } from "route/path"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { api, uid, uploadPhoto } from "lib/api"
import {
  EquipmentSignature,
  hasInk,
  type Signature,
} from "feature/equipment/component/equipment-signature"
import { useAuth } from "state/auth"
import { useApi } from "lib/hook"
import {
  Body,
  Card,
  Button,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Header,
  Icon,
  Label,
  Loading,
  Row,
  Sheet,
  useToast,
} from "component/ui"
import { makeStyles, radius, spacing, useTheme } from "design/theme"

const CONDITIONS = [
  { value: "good", label: "Good", icon: "thumb-up" as const },
  { value: "fair", label: "Fair", icon: "alert" as const },
  { value: "damaged", label: "Damaged", icon: "hammer-wrench" as const },
]

const useStyles = makeStyles((c, d) => ({
  root: { flex: 1, backgroundColor: c.surface },
  cond: {
    flex: 1,
    minWidth: 100,
    minHeight: d.primary + 8,
    borderRadius: radius.md,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  photo: { width: 88, height: 88, borderRadius: radius.sm },
  addPhoto: {
    width: 88,
    height: 88,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: c.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  footer: {
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.divider,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
}))

export default function EquipmentAction() {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const toast = useToast()
  const qc = useQueryClient()
  const { user } = useAuth()
  const { id, mode, rig_number } = useLocalSearchParams<{ rig_number?: string; id: string; mode: "checkout" | "return" }>()
  const eq = useApi<any>(`/equipment/${id}`)
  const drillers = useApi<any[]>("/drillers")
  const rigs = useApi<any[]>("/rigs")
  const [driller, setDriller] = useState(user?.role === "driller" ? user.name : "")
  const [rig, setRig] = useState(rig_number || "")
  const [cond, setCond] = useState("good")
  const [destination, setDestination] = useState("")
  const [missingItems, setMissingItems] = useState("")
  const [emptyConfirmed, setEmptyConfirmed] = useState(false)
  const [optional, setLinked] = useState<string[]>([])
  const fixed = (eq.data?.kit_choices || []).filter((item: { permanent?: boolean; removable?: boolean }) => item.permanent || item.removable).map((item: { id: string }) => item.id)
  const linked = [...new Set<string>([...fixed, ...optional])]
  const configured: KitItem[] =
    eq.data?.kit_items?.filter((item: KitContent) => !item.equipment_id).map((item: KitContent) => ({
      name: item.name,
      expected_quantity: item.quantity,
      quantity_mode: item.quantity_mode,
      ...(item.measurement_unit
        ? { measurement_value: item.measurement_value, measurement_unit: item.measurement_unit }
        : {}),
    })) || (eq.data?.kit_contents || []).map((name: string) => ({ name, expected_quantity: 1 }))
  const expectedItems: KitItem[] =
    mode === "checkout"
      ? configured
      : (eq.data?.current_loan?.checkout_kit_checklist?.map((item: KitItem) => ({
          name: item.name,
          expected_quantity: item.expected_quantity || 1,
          quantity_mode: item.quantity_mode,
          ...(item.measurement_unit
            ? { measurement_value: item.measurement_value, measurement_unit: item.measurement_unit }
            : {}),
        })) ?? configured)
  const expectedContents = expectedItems.map((item) => item.name)
  const [checkedItems, setCheckedItems] = useState<KitItem[]>([])
  const kitItems: KitItem[] = [
    ...expectedItems.map((expected) => ({
      ...expected,
      ...checkedItems.find((item) => item.name === expected.name),
    })),
    ...checkedItems.filter((item) => !expectedContents.includes(item.name)),
  ]
  const contentsConfirmed = kitItems.length
    ? kitItems.every(
        (item) =>
          item.reviewed &&
          item.status &&
          item.counted_quantity !== undefined &&
          (item.quantity_mode === "measurement"
            ? Number.isFinite(item.counted_quantity)
            : Number.isInteger(item.counted_quantity)) &&
          item.counted_quantity >= 0 &&
          item.counted_quantity <= (item.expected_quantity || 1),
      )
    : emptyConfirmed
  const missingNoteRequired = kitItems.some((item) => item.status === "missing")
  const validMissingNote =
    !missingNoteRequired ||
    Boolean(
      missingItems.trim() &&
        !["not checked", "none", "n/a"].includes(missingItems.trim().toLowerCase()),
    )
  const [handoverFrom, setHandoverFrom] = useState<string | null>(null)
  const [handoverTo, setHandoverTo] = useState<string | null>(null)
  const [notes, setNotes] = useState("")
  const [signature, setSignature] = useState<Signature>([])
  const [days, setDays] = useState("7")
  const [photos, setPhotos] = useState<{ uri: string; path?: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [permSheet, setPermSheet] = useState<null | "ask" | "settings">(null)
  const [stockTakes, setStockTakes] = useState<StockTakeDraft[]>([])
  const [stockReview, setStockReview] = useState<Record<string, any> | null>(null)
  const [stockPending, setStockPending] = useState(false)
  const checkout = mode === "checkout"

  const drillerOpts = useMemo(() => {
    const names = (drillers.data || []).map((d) => d.name)
    if (user && !names.includes(user.name)) names.unshift(user.name)
    return names.map((n) => ({ label: n, value: n }))
  }, [drillers.data, user])

  const addFrom = async (src: "camera" | "library") => {
    setPermSheet(null)
    try {
      if (src === "camera") {
        const cur = await ImagePicker.getCameraPermissionsAsync()
        if (!cur.granted) {
          if (!cur.canAskAgain) return setPermSheet("settings")
          const req = await ImagePicker.requestCameraPermissionsAsync()
          if (!req.granted) return setPermSheet(req.canAskAgain ? null : "settings")
        }
      }
      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        quality: 0.5,
        allowsEditing: false,
      }
      const r =
        src === "camera"
          ? await ImagePicker.launchCameraAsync(opts)
          : await ImagePicker.launchImageLibraryAsync(opts)
      if (!r.canceled && r.assets[0]) setPhotos((p) => [...p, { uri: r.assets[0].uri }].slice(0, 4))
    } catch (e: any) {
      toast(e.message || "Could not open camera", "error")
    }
  }

  const submit = async () => {
    if (!contentsConfirmed) return toast("Tick every kit item after checking it", "error")
    if (!validMissingNote) return toast("Add a note explaining the missing tools", "error")
    if (checkout && (!driller || !rig)) return toast("Select driller name and rig number", "error")
    if (checkout && !hasInk(signature))
      return toast("Ask the collector to sign before confirming", "error")
    setBusy(true)
    try {
      const paths: string[] = []
      for (const ph of photos) paths.push(ph.path || (await uploadPhoto(ph.uri)))
      const handover = {
        destination,
        contents_confirmed: contentsConfirmed,
        kit_checklist: kitItems,
        kit_equipment_ids: linked,
        ...(!checkout && { expected_loan_id: eq.data?.current_loan?.id }),
        missing_items_damage: missingItems,
        handed_over_by:
          handoverFrom ?? (checkout ? user?.name || "" : eq.data?.current_loan?.driller_name || ""),
        received_by: handoverTo ?? (checkout ? driller : user?.name || ""),
      }
      const body = checkout
        ? {
            ...handover,
            collector_signature: signature,
            driller_name: driller,
            rig_number: rig,
            condition: cond,
            notes,
            photos: paths,
            due_days:
              days === "indefinite" ? null : Math.max(1, Math.min(90, parseInt(days, 10) || 7)),
          }
        : { ...handover, condition: cond, notes, photos: paths }
      if (checkout && stockTakes.length) {
        const takes = stockTakePayload(stockTakes, kitItems)
        setStockReview({
          ...body,
          stock_takes: takes,
          client_ref: uid(),
          stock_takes_confirmed: true,
        })
        return
      }
      await api(`/equipment/${id}/${checkout ? "checkout" : "return"}`, { method: "POST", body })
      qc.invalidateQueries()
      toast(checkout ? "Equipment signed out" : "Equipment signed back in")
      router.back()
    } catch (e: any) {
      toast(e.message, "error")
    } finally {
      setBusy(false)
    }
  }

  const confirmStockSignout = async () => {
    if (!stockReview || busy) return
    setBusy(true)
    setStockPending(true)
    try {
      await api(`/equipment/${id}/checkout`, { method: "POST", body: stockReview })
      await qc.invalidateQueries()
      setStockPending(false)
      setStockReview(null)
      toast("Equipment signed out and selected stock taken")
      router.back()
    } catch (error: any) {
      if (error.detail?.stock_take_cancelled || [400, 422].includes(error.status)) {
        setStockPending(false)
        setStockReview(null)
      }
      toast(error.message || "Could not confirm sign-out; retry the original submission", "error")
    } finally {
      setBusy(false)
    }
  }

  if (eq.isLoading)
    return (
      <View style={s.root}>
        <Header title="Equipment" />
        <Loading />
      </View>
    )
  if (eq.isError)
    return (
      <View style={s.root}>
        <Header title="Equipment" />
        <ErrorState message={eq.error.message} onRetry={eq.refetch} />
      </View>
    )
  const e = eq.data
  if (e?.attached_to && (checkout || !e.attached_to.removable)) {
    const parent = e.attached_to
    return (
      <View style={s.root}>
        <Header title={e.code} />
        <View style={{ padding: spacing.lg, gap: spacing.md }}>
          <Body>Attached to {parent.code}. {checkout ? "Sign out the parent to take this equipment." : "Return this equipment with its parent."}</Body>
          <Button title={`Open ${parent.code}`} onPress={() => router.replace({
            pathname: PATH.EQUIPMENT_DETAIL, params: { id: parent.id },
          })} />
        </View>
      </View>
    )
  }

  return (
    <View style={s.root} testID="equipment-action-screen">
      <Header
        title={checkout ? "Sign out" : "Sign in"}
        subtitle={e ? `${e.code} · ${e.name}` : undefined}
      />
      <KeyboardAwareScrollView
        bottomOffset={120}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing.xxl }}
      >
        <ReferencePhoto
          paths={
            !checkout && e?.current_loan?.reference_photos_at_checkout
              ? e.current_loan.reference_photos_at_checkout
              : equipmentReferencePaths(e)
          }
        />
        {!!expectedContents.length && (
          <View style={{ gap: spacing.sm }}>
            <H3>Expected kit contents</H3>
            {expectedContents.map((item) => (
              <Body key={item}>• {item}</Body>
            ))}
          </View>
        )}
        {checkout ? (
          <>
            <View style={{ gap: spacing.sm }}>
              <Field
                testID="equipment-collector-name"
                label="Collector / receiving person"
                value={driller}
                onChangeText={(name) => {
                  setDriller(name)
                  setSignature([])
                }}
                maxLength={160}
              />
              <Label>Or select an existing driller</Label>
              <View style={{ marginHorizontal: -spacing.lg }}>
                <ChipRow
                  testIDPrefix="equip-driller"
                  value={driller}
                  onChange={(name) => {
                    setDriller(name)
                    setSignature([])
                  }}
                  options={drillerOpts}
                />
              </View>
            </View>
            <View style={{ gap: spacing.sm }}>
              <Field
                testID="equipment-rig-reference"
                label="Rig number"
                value={rig}
                onChangeText={setRig}
                maxLength={80}
              />
              <Label>Or select an existing rig</Label>
              <View style={{ marginHorizontal: -spacing.lg }}>
                <ChipRow
                  testIDPrefix="equip-rig"
                  value={rig}
                  onChange={setRig}
                  options={(rigs.data || []).map((r) => ({ label: r.number, value: r.number }))}
                />
              </View>
            </View>
            <ChipRow
              testIDPrefix="equipment-return-period"
              value={days}
              onChange={setDays}
              options={[
                { value: "7", label: "7 days" },
                { value: "14", label: "14 days" },
                { value: "30", label: "30 days" },
                { value: "indefinite", label: "Indefinite" },
              ]}
            />
            {days === "indefinite" ? (
              <Body>No definite return date. The loan stays signed out until returned.</Body>
            ) : (
              <Field
                testID="equip-due-days-input"
                label="Expected return (days)"
                value={days}
                onChangeText={setDays}
                keyboardType="number-pad"
              />
            )}
          </>
        ) : e?.current_loan ? (
          <View style={{ gap: 4 }}>
            <Label>Signed out to</Label>
            {!!e.current_loan.checkout_missing_items_damage && (
              <Body>Recorded at sign-out: {e.current_loan.checkout_missing_items_damage}</Body>
            )}
            <H3>
              {e.current_loan.driller_name} · {e.current_loan.rig_number}
            </H3>
            <Body>
              {e.current_loan.tracking_import
                ? `Last confirmed condition: ${e.current_loan.confirmed_condition || "Not checked"} · original collection time/signature not supplied`
                : `Condition at checkout: ${e.current_loan.checkout_condition || "Not recorded"}`}
            </Body>
          </View>
        ) : null}

        <Field
          label="Handed over by"
          value={
            handoverFrom ?? (checkout ? user?.name || "" : e?.current_loan?.driller_name || "")
          }
          onChangeText={setHandoverFrom}
          maxLength={160}
        />
        {!checkout && (
          <Field
            label="Received by"
            value={handoverTo ?? user?.name ?? ""}
            onChangeText={setHandoverTo}
            maxLength={160}
          />
        )}
        <Field
          label="Destination / confirmed location"
          value={destination}
          onChangeText={setDestination}
          maxLength={1000}
        />
        {!!eq.data?.kit_items?.some(
          (item: { missing_quantity?: number }) => item.missing_quantity,
        ) && (
          <Card style={{ gap: spacing.sm }}>
            <H3>Known missing contents</H3>
            {eq.data.kit_items
              .filter((item: { missing_quantity?: number }) => item.missing_quantity)
              .map((item: KitContent) => (
                <Body key={item.name}>
                  {item.name}: {kitAmount(item, item.missing_quantity || 0)} missing ·{" "}
                  {item.missing_note}
                </Body>
              ))}
            <Body>Verify the physical quantities below before confirming this handover.</Body>
          </Card>
        )}
        {!checkout && eq.data?.attached_to?.removable && <Body>Returning this item detaches it from {eq.data.attached_to.code}. The parent remains signed out.</Body>}
        <KitHandover
          choices={e.kit_choices}
          checkout={checkout}
          selected={linked}
          onChange={(ids) => {
            setLinked(ids.filter(id => !fixed.includes(id)))
            setEmptyConfirmed(false)
            setSignature([])
          }}
        />
        <KitChecklist
          key={`${id}-${mode}`}
          linked={!!e.kit_choices?.length}
          items={kitItems}
          returning={!checkout}
          emptyConfirmed={emptyConfirmed}
          onEmptyConfirm={(checked) => {
            setEmptyConfirmed(checked)
            setSignature([])
          }}
          onChange={(items) => {
            setCheckedItems(items)
            setSignature([])
          }}
        />
        <Field
          testID="equipment-missing-note"
          label={
            kitItems.some((item) => item.status === "missing")
              ? "Missing tools note (required)"
              : "Missing items or damage"
          }
          value={missingItems}
          onChangeText={(value) => {
            setMissingItems(value)
            if (checkout) setSignature([])
          }}
          multiline
          maxLength={2000}
        />
        <View style={{ gap: spacing.sm }}>
          <Label>Condition {checkout ? "at checkout" : "on return"}</Label>
          <Row style={{ flexWrap: "wrap" }}>
            {CONDITIONS.map((c) => {
              const on = cond === c.value
              const tone =
                c.value === "good"
                  ? colors.success
                  : c.value === "fair"
                    ? colors.warning
                    : colors.error
              return (
                <Pressable
                  key={c.value}
                  testID={`equip-condition-${c.value}`}
                  onPress={() => setCond(c.value)}
                  style={[
                    s.cond,
                    {
                      borderColor: on ? tone : colors.border,
                      backgroundColor: on ? tone : colors.surfaceSecondary,
                    },
                  ]}
                >
                  <Icon name={c.icon} size={26} color={on ? colors.onSuccess : colors.onSurface} />
                  <Body
                    style={{ fontWeight: "800", color: on ? colors.onSuccess : colors.onSurface }}
                  >
                    {c.label}
                  </Body>
                </Pressable>
              )
            })}
          </Row>
        </View>

        <Field
          testID="equip-notes-input"
          label="Notes"
          value={notes}
          onChangeText={setNotes}
          multiline
          placeholder="Hours, accessories, damage details…"
        />

        <View style={{ gap: spacing.sm }}>
          <Label>Photos (optional, up to 4)</Label>
          <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
            {photos.map((p, i) => (
              <Pressable
                key={p.uri}
                testID={`equip-photo-${i}`}
                onPress={() => setPhotos(photos.filter((_, j) => j !== i))}
              >
                <Image source={{ uri: p.uri }} style={s.photo} contentFit="cover" />
              </Pressable>
            ))}
            {photos.length < 4 && (
              <Pressable
                testID="equip-add-photo"
                style={s.addPhoto}
                onPress={() => setPermSheet("ask")}
              >
                <Icon name="camera-plus" size={30} color={colors.brandPrimary} />
              </Pressable>
            )}
          </Row>
          {photos.length > 0 && <Label>Tap a photo to remove it</Label>}
        </View>
        {checkout && kitItems.some((item) => item.status === "missing") && (
          <Body>
            Signing confirms the collector received this kit with the missing items and notes shown
            above.
          </Body>
        )}
        {checkout && (
          <StockTake
            contents={e.kit_items || []}
            warehouse={e.warehouse_id}
            items={stockTakes}
            onChange={(items) => {
              setStockTakes(items)
              setSignature([])
            }}
          />
        )}
        {!!e.kit_choices?.length && (
          <Card style={{ gap: spacing.sm }}>
            <H3>{checkout ? "Signing out" : "Returning"} · {1 + linked.length} {linked.length ? "assets" : "asset"}</H3>
            <Body>{e.code} · {e.name}</Body>
            {e.kit_choices.map((item: { id: string; name: string }) =>
              linked.includes(item.id) ? <Body key={item.id}>{item.name}</Body> : null
            )}
            {!checkout && e.kit_choices.length > linked.length && (
              <Body>{e.kit_choices.length - linked.length} will remain signed out.</Body>
            )}
          </Card>
        )}
        {checkout && <EquipmentSignature value={signature} onChange={setSignature} />}
      </KeyboardAwareScrollView>
      <KeyboardStickyView offset={{ opened: insets.bottom }}>
        <View style={[s.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          <Button
            testID="equip-submit-button"
            large
            title={checkout ? "Confirm sign out" : "Confirm return"}
            icon="check-bold"
            variant={checkout ? "primary" : "success"}
            loading={busy}
            disabled={!contentsConfirmed || !validMissingNote}
            onPress={submit}
          />
        </View>
      </KeyboardStickyView>

      <Sheet
        visible={permSheet !== null}
        onClose={() => setPermSheet(null)}
        testID="photo-source-sheet"
      >
        {permSheet === "settings" ? (
          <>
            <H3>Camera access is off</H3>
            <Body>
              Enable camera in Settings to photograph equipment condition. You can still choose from
              your library.
            </Body>
            <Button
              testID="photo-open-settings"
              title="Open settings"
              icon="cog"
              onPress={() => {
                setPermSheet(null)
                Linking.openSettings()
              }}
            />
            <Button
              testID="photo-library-fallback"
              title="Choose from library"
              variant="secondary"
              icon="image"
              onPress={() => addFrom("library")}
            />
          </>
        ) : (
          <>
            <H3>Add condition photo</H3>
            <Body>Photos protect you and the crew if equipment comes back damaged.</Body>
            <Button
              testID="photo-take"
              title="Take photo"
              icon="camera"
              onPress={() => addFrom("camera")}
            />
            <Button
              testID="photo-library"
              title="Choose from library"
              variant="secondary"
              icon="image"
              onPress={() => addFrom("library")}
            />
          </>
        )}
      </Sheet>
      <Sheet
        visible={!!stockReview}
        onClose={() => {
          if (!busy && !stockPending) setStockReview(null)
        }}
        testID="checkout-stock-review"
        maxWidth={560}
      >
        <H3>Confirm stock taken at sign-out</H3>
        <Body>
          Only these selected quantities will be deducted. Kit setup and items already in the kit do
          not deduct stock.
        </Body>
        {stockTakes.map((item) => (
          <View key={item.name} style={{ gap: 4 }}>
            <Body style={{ fontWeight: "700" }}>{item.name}</Body>
            <Body>
              {item.bin_code} · Take {item.quantity} {item.unit}
            </Body>
          </View>
        ))}
        {stockPending && (
          <Body>
            The previous result is uncertain. Retry this original sign-out; it will not deduct the
            selected stock twice.
          </Body>
        )}
        <Button
          testID="checkout-stock-confirm"
          title={stockPending ? "Retry sign-out" : "Confirm sign-out & stock taken"}
          loading={busy}
          onPress={confirmStockSignout}
        />
        <Button
          title="Keep editing"
          variant="ghost"
          disabled={busy || stockPending}
          onPress={() => setStockReview(null)}
        />
      </Sheet>
    </View>
  )
}
