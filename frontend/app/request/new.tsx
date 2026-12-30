import { warehouseIds } from "config/warehouse"
import type { Href } from "expo-router"
import { DateField } from "component/date-field"
import { requestRigLabel } from "feature/rig/model/label"
import { RequestTotal } from "feature/request/component/request-total"
import { newRequestDraft, RequestDraft } from "feature/request/model/draft"
import { SelectedProductList } from "feature/request/component/selected-product-list"
import { RigPicker, RequestRig } from "feature/request/component/rig-picker"
import { canReviewRequest, isRegionalManager, isStaff, useAuth } from "state/auth"
import { useFeatures } from "lib/feature"
import { PATH } from "route/path"
import { useEffect, useMemo, useRef, useState } from "react"
import { Pressable, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { api, uid } from "lib/api"
import { useApi } from "lib/hook"
import { CommonItems, DidYouMean } from "component/suggest"
import {
  Body,
  Button,
  Card,
  ChipRow,
  ErrorState,
  Field,
  H3,
  Header,
  Loading,
  Sheet,
  Icon,
  Label,
  Row,
  useToast,
} from "component/ui"
import { makeStyles, radius, spacing, useTheme } from "design/theme"

const useStyles = makeStyles((c, d) => ({
  root: { flex: 1, backgroundColor: c.surface },
  section: { gap: spacing.sm },
  typeBtn: {
    flex: 1,
    minHeight: d.primary,
    flexDirection: "row",
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  footer: {
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.divider,
    width: "100%", maxWidth: 1080, alignSelf: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  result: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: d.action,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: c.surfaceTertiary,
    gap: spacing.md,
  },
}))

export default function NewRequest() {
  const s = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const toast = useToast()
  const qc = useQueryClient()
  const { user } = useAuth()
  const p = useLocalSearchParams<{
    type?: string
    wh?: string
    bin_id?: string
    product_id?: string
    edit_id?: string
  }>()
  const inventoryMode = useApi<{ provider: string }>(p.edit_id ? "/inventory-mode" : null)
  const [adjustment, setAdjustment] = useState<{ preview_hash: string; effects: { product_id: string; bin_id: string; name: string; bin_code: string; unit: string; before: number; delta: number; after: number }[] } | null>(null)
  const original = useApi<any>(p.edit_id ? `/requests/${encodeURIComponent(p.edit_id)}` : null)
  const hydrated = useRef("")
  const editOriginal = useRef<any>(null)
  const [editReason, setEditReason] = useState("")
  const [reviewEdit, setReviewEdit] = useState(false)
  const editRef = useRef(uid())
  const [type, setType] = useState<"take" | "return">(p.type === "return" ? "return" : "take")
  const [wh, setWh] = useState<string>(
    isRegionalManager(user) ? user.warehouse_id || "QLD" : p.wh || user?.warehouse_id || "QLD",
  )
  const [driller, setDriller] = useState(user?.name || "")
  const canSubmitForRig = isStaff(user)
  const [drafts, setDrafts] = useState<Record<string, RequestDraft>>(() => ({
    QLD: newRequestDraft(),
    NSW: newRequestDraft(),
  }))
  const draft = drafts[wh] || newRequestDraft()
  const lines = draft.lines
  const rigChoice = draft.rig
  const assignmentChoice = draft.assignment
  const departmentChoice = draft.department
  const setDraft = (patch: Partial<RequestDraft>) =>
    setDrafts((current) => ({ ...current, [wh]: { ...current[wh], ...patch } }))
  const setLines = (lines: RequestDraft["lines"]) => setDraft({ lines })
  const setRig = (rig: string) => setDraft({ rig })
  const setAssignmentType = (assignment: RequestDraft["assignment"]) => setDraft({ assignment })
  const setDepartment = (department: string) => setDraft({ department })
  const [notes, setNotes] = useState("")
  const [search, setSearch] = useState("")
  const [unlocated, setUnlocated] = useState<any>(null)
  const [binSearch, setBinSearch] = useState("")
  const targetBins = useApi<any[]>(unlocated ? `/bins?warehouse_id=${wh}` : null)
  const [busy, setBusy] = useState(false)
  const clientRef = useRef<Record<string, string>>(Object.fromEntries(warehouseIds.map(id=>[id,uid()])))
  const drillers = useApi<any[]>("/drillers")
  const options = useApi<{
    rigs: RequestRig[]
    departments: string[]
    department_options?: { name: string; nicknames?: string[] }[]
    can_choose_department: boolean
  }>(`/request-options?warehouse_id=${encodeURIComponent(wh)}`)
  useEffect(() => {
    const request = original.data
    if (!p.edit_id || !request || hydrated.current === p.edit_id) return
    hydrated.current = p.edit_id
    editOriginal.current = request
    editRef.current = uid()
    setEditReason("")
    setReviewEdit(false)
    setWh(request.warehouse_id)
    setType(request.type)
    setDriller(request.driller_name)
    setNotes(request.notes || "")
    setDrafts((current) => ({ ...current, [request.warehouse_id]: {
      lines: request.items.map((line: any) => ({ ...line, avail: request.availability?.find((row: any) => row.product_id === line.product_id && row.bin_id === line.bin_id)?.available_quantity || 0 })),
      rig: request.rig_id || "",
      assignment: request.assignment_type || (request.department ? "department" : "rig"),
      department: request.department || "",
      date: request.request_date || "",
    } }))
  }, [p.edit_id, original.data])
  const availableRigs = useMemo(
    () => (options.data?.rigs || []).filter((r) => !r.warehouse_id || r.warehouse_id === wh),
    [options.data, wh],
  )
  const departments = options.data?.departments || []
  const rig = availableRigs.some((r) => r.id === rigChoice)
    ? rigChoice
    : availableRigs.length === 1
      ? availableRigs[0].id
      : ""
  const department = departments.includes(departmentChoice)
    ? departmentChoice
    : departments.length === 1
      ? departments[0]
      : ""
  const assignmentType = canSubmitForRig
    ? assignmentChoice
    : !availableRigs.length && departments.length
      ? "department"
      : !options.data?.can_choose_department || !departments.length
        ? "rig"
        : assignmentChoice
  const selectedRig = availableRigs.find((r) => r.id === rig)
  const rigNumber = assignmentType === "rig" ? selectedRig?.number || "" : ""
  const features = useFeatures()
  const kits = useApi<any[]>(
    rigNumber && features.enabled("rig_kits")
      ? `/kits?rig=${encodeURIComponent(rigNumber)}&warehouse_id=${wh}`
      : null,
  )
  const results = useApi<any[]>(
    search.trim().length >= 2
      ? `/products?warehouse_id=${wh}&q=${encodeURIComponent(search.trim())}`
      : null,
  )

  useEffect(() => {
    if (p.edit_id || !p.bin_id || !p.product_id) return
    api(`/bins/${p.bin_id}`)
      .then((b) => {
        const it = b.items.find((x: any) => x.product_id === p.product_id)
        if (it)
          setDrafts((current) => {
            const warehouse = b.warehouse_id || p.wh || user?.warehouse_id || "QLD"
            return {
              ...current,
              [warehouse]: {
                ...(current[warehouse] || newRequestDraft()),
                lines: [
                  {
                    product_id: it.product_id,
                    sku: it.sku,
                    name: it.name,
                    unit: it.unit,
                    bin_id: b.id,
                    bin_code: b.code,
                    qty: 1,
                    avail: it.qty, used_qty: it.used_qty, used_review: it.used_review,
                  },
                ],
              },
            }
          })
      })
      .catch(() => {})
  }, [p.bin_id, p.product_id, p.wh, user?.warehouse_id])

  const drillerOpts = useMemo(() => {
    const names = (drillers.data || []).map((d) => d.name)
    if (user && !names.includes(user.name)) names.unshift(user.name)
    return names.map((n) => ({ label: n, value: n }))
  }, [drillers.data, user])

  const addLine = (prod: any, loc: any) => {
    if (lines.some((l) => l.product_id === prod.id && l.bin_id === loc.bin_id))
      return toast("Already in this request", "info")
    setLines([
      ...lines,
      {
        product_id: prod.id,
        sku: prod.sku,
        name: prod.name,
        unit: prod.unit,
        bin_id: loc.bin_id,
        bin_code: loc.bin_code,
        qty: 1,
        avail: loc.qty, used_qty: loc.used_qty, used_review: loc.used_review,
      },
    ])
    setSearch("")
  }

  const applyKit = (k: any) => {
    const next = [...lines]
    const skipped: string[] = []
    for (const it of k.items) {
      if (!it.bin_id) {
        skipped.push(it.sku)
        continue
      }
      const qty = it.qty
      if (qty < it.qty) skipped.push(`${it.sku} (${qty}/${it.qty})`)
      const i = next.findIndex((l) => l.product_id === it.product_id && l.bin_id === it.bin_id)
      const line = {
        product_id: it.product_id,
        sku: it.sku,
        name: it.name,
        unit: it.unit,
        bin_id: it.bin_id,
        bin_code: it.bin_code,
        qty,
        avail: it.avail, used_qty: it.used_qty, used_review: it.used_review,
      }
      if (i >= 0) next[i] = line
      else next.push(line)
    }
    setLines(next)
    if (!notes) setNotes(`Kit: ${k.name}`)
    toast(
      skipped.length ? `Kit added · short: ${skipped.join(", ")}` : `${k.name} added`,
      skipped.length ? "info" : "success",
    )
  }

  const sourceRequest = editOriginal.current || original.data
  const adjusting = Boolean(p.edit_id && sourceRequest?.status === "approved")
  const editable = !p.edit_id || (original.data?.status === sourceRequest?.status && (
    sourceRequest?.status === "pending" ? sourceRequest?.submitted_by_id === user?.id || canReviewRequest(user, sourceRequest)
      : adjusting && inventoryMode.data?.provider === "internal" && canReviewRequest(user, sourceRequest)
  ))
  const changed = !p.edit_id || !sourceRequest || JSON.stringify({
    driller, notes, date: draft.date || null, rig: assignmentType === "rig" ? rig : null,
    department: assignmentType === "department" ? department : null,
    items: lines.map(({ product_id, bin_id, qty }) => ({ product_id, bin_id, qty })),
  }) !== JSON.stringify({
    driller: sourceRequest.driller_name, notes: sourceRequest.notes || "", date: sourceRequest.request_date || null,
    rig: sourceRequest.rig_id || null, department: sourceRequest.department || null,
    items: sourceRequest.items.map(({ product_id, bin_id, qty }: any) => ({ product_id, bin_id, qty })),
  })
  const requestBody = () => ({
          type,
          warehouse_id: wh,
          driller_name: driller,
          assignment_type: assignmentType,
          rig_id: assignmentType === "rig" ? rig : null,
          rig_number: rigNumber,
          department: assignmentType === "department" ? department : null,
          notes,
          client_ref: p.edit_id ? editRef.current : clientRef.current[wh],
          ...(p.edit_id ? { expected_revision: sourceRequest.revision || 0, reason: editReason.trim(), confirm: true, ...(adjusting && adjustment ? { preview_hash: adjustment.preview_hash } : {}) } : {}),
          request_date: draft.date || null,
          items: lines.map((l) => ({ product_id: l.product_id, bin_id: l.bin_id, qty: l.qty })),
        })
  const submit = async (confirmed = false) => {
    if (busy || !editable || !changed) return
    if (p.edit_id && !confirmed) {
      if (editReason.trim().length < 3) return toast("Add a reason for the edit", "error")
      if (adjusting) {
        setBusy(true)
        try {
          const preview = await api(`/requests/${p.edit_id}/adjustment/preview`, { method: "POST", body: requestBody() })
          setAdjustment(preview)
          setReviewEdit(true)
        } catch (error) {
          toast(error instanceof Error ? error.message : "Could not review adjustment", "error")
        } finally { setBusy(false) }
      } else setReviewEdit(true)
      return
    }
    if ((!p.edit_id || draft.date) && (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date) || Number.isNaN(Date.parse(draft.date))))
      return toast("Choose a valid request date", "error")
    if (!driller.trim()) return toast("Select the person collecting / returning", "error")
    if (!options.data || options.isError)
      return toast("Request assignments could not be loaded", "error")
    if (assignmentType === "rig" && !selectedRig) return toast("Select an allowed rig", "error")
    if (assignmentType === "department" && !departments.includes(department))
      return toast("Select an allowed department", "error")
    if (!lines.length) return toast("Add at least one item", "error")
    setBusy(true)
    try {
      const r = await api(p.edit_id ? `/requests/${encodeURIComponent(p.edit_id)}` : "/requests", {
        method: p.edit_id ? "PATCH" : "POST",
        body: requestBody(),
      })
      qc.invalidateQueries()
      toast(p.edit_id ? `Request ${r.number} ${adjusting ? "adjusted" : "updated"}` : `Request ${r.number} sent for approval`)
      router.replace({ pathname: PATH.REQUEST_DETAIL, params: { id: r.id } })
    } catch (e: any) {
      toast(e.message, "error")
    } finally {
      setBusy(false)
    }
  }

  if (p.edit_id && (original.isLoading || original.isError || !original.data)) return (
    <View style={s.root}><Header title="Edit stock request" />{original.isError ? <ErrorState message={original.error.message} onRetry={original.refetch} /> : <Loading />}</View>
  )
  return (
    <View style={s.root} testID="new-request-screen">
      <Header title={p.edit_id ? `${adjusting ? "Adjust" : "Edit"} ${original.data?.number || "request"}` : "Stock request"} subtitle={adjusting ? "Approved stock adjustment" : "Manager approval required"} />
      <KeyboardAwareScrollView
        bottomOffset={120}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ width: "100%", maxWidth: 1080, alignSelf: "center", padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl }}
      >
        {!!p.edit_id && <Card><Body>{editable ? (adjusting ? "Adjust this approved request and review the stock difference. Confirmation posts only that difference and keeps the original approval." : "Edit this pending request, then review your changes. Stock will not change until approval.") : "This request is no longer editable. Return to its details to view the latest status."}</Body><Body>Warehouse: {wh} · Type: {type}</Body></Card>}
        <Row>
          {(["take", "return"] as const).map((t) => (
            <Pressable
              key={t}
              testID={`request-type-${t}`}
              disabled={!!p.edit_id}
              onPress={() => setType(t)}
              style={[
                s.typeBtn,
                {
                  borderColor: type === t ? colors.brandPrimary : colors.border,
                  backgroundColor: type === t ? colors.selection : colors.surfaceSecondary,
                },
              ]}
            >
              <Icon
                name={t === "take" ? "arrow-up-bold-box" : "arrow-down-bold-box"}
                size={20}
                color={type === t ? colors.onSelection : colors.onSurface}
              />
              <Body
                style={{
                  fontWeight: "800",
                  color: type === t ? colors.onSelection : colors.onSurface,
                }}
              >
                {t === "take" ? "TAKE STOCK" : "RETURN STOCK"}
              </Body>
            </Pressable>
          ))}
        </Row>

        {!p.edit_id && !isRegionalManager(user) && (
          <View style={s.section}>
            <Label>Warehouse</Label>
            <View style={{ marginHorizontal: -spacing.lg }}>
              <ChipRow
                testIDPrefix="request-wh"
                value={wh}
                onChange={(v) => {
                  setWh(v)
                  setSearch("")
                  setUnlocated(null)
                }}
                options={[
                  {
                    label: `Queensland${drafts.QLD.lines.length ? ` (${drafts.QLD.lines.length})` : ""}`,
                    value: "QLD",
                  },
                  {
                    label: `New South Wales${drafts.NSW.lines.length ? ` (${drafts.NSW.lines.length})` : ""}`,
                    value: "NSW",
                  },
                ]}
              />
            </View>
          </View>
        )}

        <DateField
          testID="request-date-input"
          label="Request date (YYYY-MM-DD)"
          value={draft.date}
          onChangeText={(date) => setDraft({ date })}
          maxLength={10}
          placeholder="YYYY-MM-DD"
        />
        {!isRegionalManager(user) && (
          <Body>
            One request per warehouse. Your selected products and quantities are kept when you
            switch states.
          </Body>
        )}
        <View style={s.section}>
          <Field
            testID="request-person-input"
            label="Person collecting / returning"
            value={driller}
            onChangeText={setDriller}
            maxLength={100}
            placeholder="Enter the person's name"
          />
          <Label>Or choose an existing person</Label>
          <View style={{ marginHorizontal: -spacing.lg }}>
            <ChipRow
              testIDPrefix="request-driller"
              value={driller}
              onChange={setDriller}
              options={drillerOpts}
            />
          </View>
        </View>
        {options.isLoading ? (
          <Loading text="Loading request assignments…" />
        ) : options.isError ? (
          <ErrorState message={options.error.message} onRetry={options.refetch} />
        ) : (
          <View style={s.section}>
            <Label>{canSubmitForRig ? "Submit on behalf of" : "Request for"}</Label>
            {options.data?.can_choose_department &&
              departments.length > 0 &&
              (canSubmitForRig || availableRigs.length > 0) && (
                <ChipRow
                  testIDPrefix="request-assignment-type"
                  value={assignmentType}
                  onChange={(value) => setAssignmentType(value as "rig" | "department")}
                  options={[
                    { value: "rig", label: "Rig" },
                    { value: "department", label: "Department" },
                  ]}
                />
              )}
            {assignmentType === "rig" ? (
              <RigPicker key={wh} rigs={availableRigs} value={rig} onChange={setRig} />
            ) : (
              <ChipRow
                testIDPrefix="request-department"
                value={department}
                onChange={setDepartment}
                options={departments.map((value) => ({
                  label: [
                    value,
                    ...(options.data?.department_options?.find((item) => item.name === value)
                      ?.nicknames || []),
                  ].join(" · "),
                  value,
                }))}
              />
            )}
            {canSubmitForRig && (
              <Body>
                {isRegionalManager(user)
                  ? `Choose a rig in your assigned state (${wh}).`
                  : "Choose a warehouse and any rig based there."}
              </Body>
            )}
            {selectedRig && assignmentType === "rig" && (
              <Body testID="request-recipient-summary">
                Request for {requestRigLabel(selectedRig)} · {wh} · submitted by {user?.name}
              </Body>
            )}
            <Button
              title="Refresh assignments"
              variant="ghost"
              loading={options.isFetching}
              onPress={() => {
                void options.refetch()
              }}
            />
            {!availableRigs.length && !departments.length && (
              <Body>
                No request assignments available. Ask an administrator to configure your access.
              </Body>
            )}
          </View>
        )}

        {type === "take" && !!rigNumber && (kits.data || []).length > 0 && (
          <View style={s.section} testID="request-kits">
            <Label>{rigNumber} kits</Label>
            {(kits.data || []).map((k) => (
              <Card
                key={k.id}
                testID={`request-kit-${k.id}`}
                style={{ gap: spacing.sm, borderColor: colors.brandSecondary }}
              >
                <Row style={{ justifyContent: "space-between" }}>
                  <View style={{ flex: 1 }}>
                    <Body style={{ color: colors.onSurface, fontWeight: "800" }}>{k.name}</Body>
                    <Label>
                      {k.items.length} items{k.short ? ` · ${k.short} short` : ""}
                    </Label>
                  </View>
                  <Button
                    testID={`request-kit-apply-${k.id}`}
                    title="Add kit"
                    icon="package-variant-plus"
                    onPress={() => applyKit(k)}
                  />
                </Row>
              </Card>
            ))}
          </View>
        )}

        <View style={s.section}>
          <Button title="Customize / print pick list" icon="printer" variant="ghost" onPress={()=>router.push(`${PATH.PICK_LIST}?wh=${encodeURIComponent(wh)}` as Href)}/>
          <SelectedProductList approvedLines={adjusting ? sourceRequest.items : []} lines={lines} warehouse={wh} type={type} onChange={setLines} />
          {!search && (
            <CommonItems
              wh={wh}
              rig={rigNumber || undefined}
              onPick={(prod) => {
                const locs = (prod.locations || []).filter((l: any) => l.warehouse_id === wh)
                const loc =
                  type === "take" ? [...locs].sort((a: any, b: any) => b.qty - a.qty)[0] : locs[0]
                if (!loc) return toast(`No ${prod.sku} on hand in ${wh}`, "error")
                addLine(prod, loc)
              }}
            />
          )}
          <Field
            testID="request-add-item-search"
            value={search}
            onChangeText={setSearch}
            placeholder="Add item: search SKU or name"
            autoCapitalize="characters"
          />
          <DidYouMean
            q={search}
            wh={wh}
            show={!results.isLoading && (results.data?.length ?? 0) < 2}
            onPick={(t) => setSearch(t)}
            testID="request-did-you-mean"
          />
          {(results.data || []).map((prod) => (
            <View key={prod.id} style={{ gap: spacing.xs }}>
              <Body style={{ color: colors.onSurface, fontWeight: "700" }}>
                {prod.sku} · {prod.name}
              </Body>
              {prod.locations.length === 0 && (
                <Button
                  title="Select requested bin"
                  variant="secondary"
                  onPress={() => {
                    setBinSearch("")
                    setUnlocated(prod)
                  }}
                />
              )}
              {prod.locations.map((loc: any) => (
                <Pressable
                  key={loc.bin_id}
                  testID={`request-add-${prod.sku}-${loc.bin_code}`}
                  style={s.result}
                  onPress={() => addLine(prod, loc)}
                >
                  <Body>
                    Bin {loc.bin_code} · {loc.qty} {prod.unit}{loc.used_review ? " · recheck used count" : loc.used_qty ? ` · ${loc.used_qty} used` : ""}
                  </Body>
                  <Icon name="plus-circle" size={20} color={colors.brandPrimary} />
                </Pressable>
              ))}
            </View>
          ))}
          <Button
            testID="request-scan-bin"
            title="Scan a bin instead"
            icon="qrcode-scan"
            variant="ghost"
            onPress={() => router.push(PATH.SCAN)}
          />
        </View>

        <Field
          testID="request-notes-input"
          label="Notes (optional)"
          value={notes}
          onChangeText={setNotes}
          multiline
          placeholder="Hole ID, job number, reason…"
        />
      </KeyboardAwareScrollView>
      <Sheet visible={Boolean(unlocated)} onClose={() => setUnlocated(null)}>
        <H3>Select requested bin</H3>
        <Body>
          {unlocated?.sku} has no stock location in {wh}. Choose where the arriving item should be
          received.
        </Body>
        <Field
          label="Find bin"
          value={binSearch}
          onChangeText={setBinSearch}
          placeholder="Section or bin code"
        />
        {targetBins.isLoading ? (
          <Loading />
        ) : targetBins.isError ? (
          <ErrorState message={targetBins.error.message} onRetry={targetBins.refetch} />
        ) : (
          <>
            {(targetBins.data || [])
              .filter((bin) => bin.code.toLowerCase().includes(binSearch.toLowerCase()))
              .slice(0, 30)
              .map((bin) => (
                <Button
                  key={bin.id}
                  title={bin.code}
                  variant="secondary"
                  onPress={() => {
                    addLine(unlocated, { bin_id: bin.id, bin_code: bin.code, qty: 0 })
                    setUnlocated(null)
                  }}
                />
              ))}
            {!targetBins.data?.length && (
              <Body>No active bins in this warehouse. Ask a manager to add one.</Body>
            )}
          </>
        )}
      </Sheet>
      <Sheet visible={reviewEdit} onClose={() => { if (!busy) setReviewEdit(false) }} header={<Row><H3>{adjusting ? "Review approved adjustment" : "Review request changes"}</H3><Button title="Close" variant="ghost" disabled={busy} onPress={() => setReviewEdit(false)} /></Row>}>
        <Body>{original.data?.number} · {type} · {wh}</Body>
        <Body>{driller} · {assignmentType === "rig" ? requestRigLabel(selectedRig || "") : department} · {draft.date || "No date"}</Body>
        {lines.map((line) => <Card key={`${line.product_id}:${line.bin_id}`} style={{ padding: 10 }}><Body>{line.name} · {line.sku}</Body><Body>{line.qty} {line.unit} · {line.bin_code}</Body></Card>)}
        <RequestTotal lines={lines} />
        {!!notes && <Body>Notes: {notes}</Body>}
        <Body>Reason: {editReason}</Body>
        {adjusting ? <View style={{ gap: 8 }}>
          <H3>Warehouse stock difference</H3>
          {adjustment?.effects.map((effect) => <Card key={`${effect.product_id}:${effect.bin_id}`} style={{ padding: 10 }}><Body>{effect.name} · {effect.bin_code}</Body><Body>{effect.before} → {effect.after} {effect.unit} ({effect.delta > 0 ? "+" : ""}{effect.delta})</Body></Card>)}
          {!adjustment?.effects.length && <Body>No warehouse quantity change; only the request details change.</Body>}
          <Body>Confirming applies only this stock difference. The request stays approved; original approval and all earlier movements remain recorded.</Body>
        </View> : <Body>The request stays pending. Stock quantities do not change until approval. Previous details remain in the audit trail.</Body>}
        <Button testID="request-edit-confirm" title={adjusting ? "Confirm stock adjustment" : "Confirm changes"} loading={busy} onPress={() => submit(true)} />
        <Button title="Keep editing" variant="ghost" disabled={busy} onPress={() => { setReviewEdit(false); setAdjustment(null) }} />
      </Sheet>
      <KeyboardStickyView offset={{ opened: insets.bottom }}>
        <View style={[s.footer, { paddingBottom: insets.bottom + spacing.md, gap: spacing.sm }]}>
          {!!p.edit_id && <Field testID="request-edit-reason" label="Reason for change" value={editReason} onChangeText={setEditReason} />}
          <RequestTotal lines={lines} />
          <Button
            testID="request-submit-button"
            large
            title={p.edit_id ? "Review changes" : `Submit ${type} request`}
            icon="send"
            loading={busy}
            disabled={
              !editable || !changed || (Boolean(p.edit_id) && editReason.trim().length < 3) ||
              !lines.length ||
              !driller.trim() ||
              options.isLoading ||
              options.isError ||
              (assignmentType === "rig" ? !selectedRig : !departments.includes(department))
            }
            onPress={() => submit()}
          />
        </View>
      </KeyboardStickyView>
    </View>
  )
}
