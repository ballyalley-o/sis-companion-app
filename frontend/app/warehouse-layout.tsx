import { useState } from "react"
import { Pressable, ScrollView, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { type WarehouseLayout } from "lib/tool/warehouse-map"
import { isRegionalManager, isStaff, useAuth } from "state/auth"
import { Body, Button, Card, ChipRow, ErrorState, Field, H3, Header, Label, Loading, Row, useToast } from "component/ui"
import { spacing, useTheme } from "design/theme"

type Section = WarehouseLayout["sections"][number]
export default function WarehouseLayoutEditor() {
  const params = useLocalSearchParams<{ wh?: string }>()
  const { user } = useAuth()
  const [warehouse, setWarehouse] = useState(isRegionalManager(user) ? user.warehouse_id || "QLD" : params.wh || "QLD")
  const query = useApi<WarehouseLayout>(isStaff(user) ? `/warehouse-layout/${warehouse}` : null)
  const { colors } = useTheme()
  return <View style={{ flex: 1, backgroundColor: colors.surface }}><Header title="Warehouse layout" />
    {!isStaff(user) ? <Body>Warehouse staff access is required.</Body> : <>
      {!isRegionalManager(user) && <ChipRow testIDPrefix="layout-warehouse" value={warehouse} onChange={setWarehouse} options={["QLD", "NSW"].map(value => ({ value, label: value }))} />}
      {query.isLoading ? <Loading /> : query.isError ? <ErrorState message={query.error.message} onRetry={query.refetch} /> : query.data && <LayoutForm key={warehouse} layout={query.data} />}
    </>}
  </View>
}
function LayoutForm({ layout }: { layout: WarehouseLayout }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const query = useQueryClient()
  const toast = useToast()
  const [draft, setDraft] = useState(() => JSON.parse(JSON.stringify(layout)) as WarehouseLayout)
  const [selected, setSelected] = useState(0)
  const [counts, setCounts] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const section = draft.sections[selected]
  const update = (change: Partial<Section>) => setDraft(current => ({ ...current, sections: current.sections.map((row, index) => index === selected ? { ...row, ...change } : row) }))
  const move = (x: number, y: number) => update({ x: Math.max(0, Math.min(1060 - section.width, section.x + x)), y: Math.max(0, Math.min(735 - section.height, section.y + y)) })
  const save = async () => {
    if (busy) return
    if (Object.values(counts).some(value => !/^\d+(\s*,\s*\d+)*$/.test(value.trim()))) return toast("Enter bay counts as whole numbers separated by commas", "error")
    setBusy(true)
    try {
      await api(`/warehouse-layout/${layout.warehouse_id}`, { method: "PUT", body: { title: draft.title, expected_revision: draft.revision, sections: draft.sections } })
      await query.invalidateQueries()
      toast("Layout saved and bin positions set up. Existing stock was not moved.")
      router.back()
    } catch (error) { toast(error instanceof Error ? error.message : "Could not save layout", "error") }
    finally { setBusy(false) }
  }
  return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl, maxWidth: 1050, width: "100%", alignSelf: "center" }}>
    <Body>Each warehouse has its own plan. Change the layout here when you move: add sections, change rack levels/bays, and adjust their position. Saving creates missing bin positions and keeps existing bin IDs, stock and history.</Body>
    <Field label="Warehouse / layout name" value={draft.title} onChangeText={title => setDraft(current => ({ ...current, title }))} maxLength={120} />
    <Label>Preview · tap a section to edit it</Label>
    <View style={{ width: "100%", aspectRatio: 1060 / 735, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border }}>
      {draft.sections.map((row, index) => <Pressable key={index} accessibilityRole="button" accessibilityLabel={`Edit ${row.code}`} onPress={() => setSelected(index)} style={{ position: "absolute", left: `${row.x / 1060 * 100}%`, top: `${row.y / 735 * 100}%`, width: `${row.width / 1060 * 100}%`, height: `${row.height / 735 * 100}%`, borderWidth: index === selected ? 3 : 1, borderColor: /^#[a-fA-F0-9]{6}$/.test(row.color) ? row.color : colors.border, backgroundColor: colors.surfaceTertiary, padding: 5, overflow: "hidden" }}><Label>{row.code}</Label><Body style={{ fontSize: 10 }}>{row.area}</Body></Pressable>)}
    </View>
    <ChipRow testIDPrefix="layout-section" value={String(selected)} onChange={value => setSelected(Number(value))} options={draft.sections.map((row, index) => ({ value: String(index), label: row.code }))} />
    <Button title="Add section" icon="plus" variant="secondary" disabled={draft.sections.length >= 50} onPress={() => {
      const number = Math.max(0, ...draft.sections.map(row => Number(row.code.replace("SEC", "")) || 0)) + 1
      setDraft(current => ({ ...current, sections: [...current.sections, { code: `SEC${number}`, area: "Consumables", aisle: "", color: "#2865df", x: 30, y: 200, width: 300, height: 120, orientation: "horizontal", bays_per_level: [6, 6] }] }))
      setSelected(draft.sections.length)
    }} />
    {section && <Card style={{ gap: spacing.md }}>
      <H3>{section.code}</H3>
      <Field label="Section code" value={section.code} onChangeText={code => update({ code: code.toUpperCase() })} autoCapitalize="characters" placeholder="SEC5" />
      <Field label="Area / purpose" value={section.area} onChangeText={area => update({ area })} placeholder="Operations or Consumables" maxLength={80} />
      <Field label="Aisle / access label" value={section.aisle || ""} onChangeText={aisle => update({ aisle })} maxLength={100} />
      <Field label="Bays on each level, bottom to top" value={counts[selected] ?? section.bays_per_level?.join(", ") ?? ""} placeholder="8, 8, 14, 14" onChangeText={value => {
        setCounts(current => ({ ...current, [selected]: value }))
        if (/^\d+(\s*,\s*\d+)*$/.test(value.trim())) update({ bays_per_level: value.split(",").map(Number) })
      }} />
      <Body>One number per level. For example 8, 8, 14, 14 creates four levels; append another number to add a level. Bay codes are padded automatically: B01, B02… B10.</Body>
      <ChipRow testIDPrefix="layout-orientation" value={section.orientation || "horizontal"} onChange={orientation => update({ orientation })} options={[{ value: "horizontal", label: "Horizontal" }, { value: "vertical", label: "Vertical" }]} />
      <Label>Position</Label><Row style={{ flexWrap: "wrap" }}><Button title="Left" variant="secondary" onPress={() => move(-20, 0)} /><Button title="Right" variant="secondary" onPress={() => move(20, 0)} /><Button title="Up" variant="secondary" onPress={() => move(0, -20)} /><Button title="Down" variant="secondary" onPress={() => move(0, 20)} /></Row>
      {([['x', 'Left position (%)', 1060], ['y', 'Top position (%)', 735], ['width', 'Width (%)', 1060], ['height', 'Height (%)', 735]] as const).map(([key, label, extent]) => <Field key={key} label={label} keyboardType="decimal-pad" value={String(Math.round(section[key] / extent * 10000) / 100)} onChangeText={value => { if (/^\d*(\.\d*)?$/.test(value)) update({ [key]: Number(value) / 100 * extent }) }} />)}
      <Field label="Section colour (hex)" value={section.color} onChangeText={color => update({ color })} maxLength={7} />
      <Button title="Remove section from plan" variant="ghost" disabled={draft.sections.length === 1} onPress={() => { setDraft(current => ({ ...current, sections: current.sections.filter((_, index) => index !== selected) })); setCounts({}); setSelected(0) }} />
    </Card>}
    <Body>Removing a position from the drawing does not delete or relocate its contents. Old locations remain available for review; move their contents before archiving them. Publishing cannot overwrite a newer layout revision.</Body>
    <Button title={`Save layout & set up bins · revision ${draft.revision + 1}`} icon="content-save" loading={busy} onPress={save} />
    <Button title="Reload saved layout" variant="ghost" disabled={busy} onPress={() => { setDraft(JSON.parse(JSON.stringify(layout))); setCounts({}); setSelected(0) }} />
  </ScrollView>
}
