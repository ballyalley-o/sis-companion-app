import { warehouseIds, warehouseLabel } from "config/warehouse"
import { PATH } from "route/path"
import { useDraftHistory } from "lib/hook/draft-history"
import { TermEditor } from "component/term-editor"
import { useRef, useState, type ComponentRef } from "react"
import { Pressable, ScrollView, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import {
  locatorView,
  locatorViews,
  sectionView,
  findLayoutSpace,
  layoutSections,
  binCode,
  bayNumbers,
  type WarehouseLayout,
} from "lib/tool/warehouse-map"
import { isRegionalManager, useAuth } from "state/auth"
import {
  Body,
  Button,
  Card,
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
import { spacing, useTheme } from "design/theme"

type Section = WarehouseLayout["sections"][number]
export default function WarehouseLayoutEditor() {
  const params = useLocalSearchParams<{ wh?: string; view?: string }>()
  const { user } = useAuth()
  const [warehouse, setWarehouse] = useState(
    isRegionalManager(user) ? user.warehouse_id || "QLD" : params.wh || "QLD",
  )
  const query = useApi<WarehouseLayout>(
    user?.role === "admin" ? `/warehouse-layout/${warehouse}` : null,
  )
  const { colors } = useTheme()
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header title="Warehouse layout" />
      {user?.role !== "admin" ? (
        <Body>Only an administrator can edit warehouse locations.</Body>
      ) : (
        <>
          {!isRegionalManager(user) && (
            <ChipRow
              testIDPrefix="layout-warehouse"
              value={warehouse}
              onChange={setWarehouse}
              options={warehouseIds.map((value) => ({ value, label: warehouseLabel(value) }))}
            />
          )}
          {query.isLoading ? (
            <Loading />
          ) : query.isError ? (
            <ErrorState message={query.error.message} onRetry={query.refetch} />
          ) : (
            query.data && (
              <LayoutForm key={warehouse} layout={query.data} initialView={params.view} />
            )
          )}
        </>
      )}
    </View>
  )
}
function LayoutForm({ layout, initialView }: { layout: WarehouseLayout; initialView?: string }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const query = useQueryClient()
  const toast = useToast()
  const { draft, setDraft, undo, redo, canUndo, canRedo } = useDraftHistory<WarehouseLayout>(
    JSON.parse(JSON.stringify(layout)),
  )
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const [detailY, setDetailY] = useState(0)
  const [step, setStep] = useState("10")
  const dirty = JSON.stringify(draft) !== JSON.stringify(layout)
  const [view, setView] = useState(locatorView(initialView))
  const [selected, setSelected] = useState(() =>
    layout.sections.findIndex((row) => sectionView(row) === locatorView(initialView)),
  )
  const [counts, setCounts] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [confirmSave, setConfirmSave] = useState(false)
  const [confirmWarehouse, setConfirmWarehouse] = useState("")
  const [removalReason, setRemovalReason] = useState("")
  const positions = (value: WarehouseLayout) =>
    layoutSections(value).flatMap((section) =>
      Array.from({ length: section.levels }, (_, i) =>
        bayNumbers(section, i + 1).map((bay) => binCode(section, i + 1, bay)),
      ).flat(),
    )
  const nextCodes = new Set(positions(draft))
  const removedCodes = layout.configured
    ? positions(layout).filter((code) => !nextCodes.has(code))
    : []
  const section = draft.sections[selected]
  const update = (change: Partial<Section>) =>
    setDraft((current) => ({
      ...current,
      sections: current.sections.map((row, index) =>
        index === selected ? { ...row, ...change } : row,
      ),
    }))
  const move = (x: number, y: number) =>
    update({
      x: Math.max(0, Math.min(1060 - section.width, section.x + x)),
      y: Math.max(0, Math.min(735 - section.height, section.y + y)),
    })
  const add = (kind: "rack" | "container" | "yard" | "storeroom") => {
    const size = kind === "yard" ? { width: 380, height: 140 } : { width: 240, height: 140 }
    const position = findLayoutSpace(
      draft.sections.filter((row) => sectionView(row) === sectionView({ kind })),
      size.width,
      size.height,
    )
    if (!position)
      return toast("No free map space. Resize or move an area before adding another.", "error")
    const prefix =
      kind === "rack"
        ? "SEC"
        : kind === "container"
          ? "CON"
          : kind === "storeroom"
            ? "STOREROOM"
            : "YARD"
    let number = 1
    let code = kind === "yard" ? prefix : `${prefix}${kind === "container" ? "01" : "1"}`
    while (draft.sections.some((row) => row.code === code)) {
      number++
      code = `${prefix}${kind === "container" ? String(number).padStart(2, "0") : number}`
    }
    const row: Section = {
      code,
      kind,
      name: kind === "yard" ? "Yard" : kind === "storeroom" ? "Storeroom" : "",
      size: "",
      area:
        kind === "rack"
          ? "Consumables"
          : kind === "yard"
            ? "Outdoor storage"
            : kind === "storeroom"
              ? "Storeroom"
              : "Container storage",
      aisle: "",
      color: kind === "yard" ? "#128153" : "#2865df",
      ...position,
      ...size,
      orientation: "horizontal",
      bays_per_level: kind === "rack" ? [6, 6] : [1],
    }
    setDraft((current) => ({ ...current, sections: [...current.sections, row] }))
    setSelected(draft.sections.length)
    setView(sectionView({ kind }))
  }
  const addPreset = () => {
    const sections = [...draft.sections]
    for (const code of layout.container_presets || []) {
      if (sections.some((section) => section.code === code)) continue
      if (sections.length >= 50) return toast("A warehouse supports at most 50 areas.", "error")
      const position = findLayoutSpace(
        sections.filter((row) => sectionView(row) === "yard"),
        110,
        90,
      )
      if (!position)
        return toast(
          "Not enough free space for the container set. Resize or move areas first.",
          "error",
        )
      sections.push({
        code,
        kind: "container",
        name: code,
        size: "",
        area: "Container storage",
        aisle: "Yard container access",
        ...position,
        width: 110,
        height: 90,
        color: "#607D8B",
        orientation: "horizontal",
        bays_per_level: [1],
      })
    }
    setDraft((current) => ({ ...current, sections }))
    toast("SIS containers added to the draft. Review their positions, then save.")
  }
  const save = async (confirmed = false) => {
    if (busy) return
    if (
      removedCodes.length &&
      (!confirmed ||
        confirmWarehouse.trim() !== warehouseLabel(layout.warehouse_id) ||
        removalReason.trim().length < 3)
    ) {
      setConfirmSave(true)
      return
    }
    if (Object.values(counts).some((value) => !/^\d+(\s*,\s*\d+)*$/.test(value.trim())))
      return toast("Enter bay counts as whole numbers separated by commas", "error")
    setBusy(true)
    try {
      await api(`/warehouse-layout/${layout.warehouse_id}`, {
        method: "PUT",
        body: {
          title: draft.title,
          expected_revision: draft.revision,
          sections: draft.sections,
          confirmed_removed_bins: confirmed ? removedCodes : [],
          removal_reason: confirmed ? removalReason.trim() : "",
        },
      })
      setConfirmSave(false)
      await query.invalidateQueries()
      toast("Layout saved and bin positions set up. Existing stock was not moved.")
      if (router.canGoBack()) router.back()
      else
        router.replace({ pathname: PATH.WAREHOUSE_MAP, params: { wh: layout.warehouse_id, view } })
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save layout", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{
          padding: spacing.lg,
          gap: spacing.lg,
          paddingBottom: insets.bottom + 190,
          maxWidth: 1050,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <Body>
          Each warehouse has its own plan. Add racks, containers and yard areas; change names, size,
          storage positions and placement when you move. Saving creates missing bin positions and
          keeps existing bin IDs, stock and history.
        </Body>
        <Row style={{ flexWrap: "wrap" }}>
          <Button
            testID="layout-undo"
            title="Undo"
            icon="undo"
            variant="secondary"
            disabled={!canUndo || busy}
            onPress={() => {
              undo()
              setCounts({})
            }}
          />
          <Button
            testID="layout-redo"
            title="Redo"
            icon="redo"
            variant="secondary"
            disabled={!canRedo || busy}
            onPress={() => {
              redo()
              setCounts({})
            }}
          />
          <Label>{dirty ? "Unsaved changes" : "Saved layout"}</Label>
        </Row>
        <Field
          label="Warehouse / layout name"
          value={draft.title}
          onChangeText={(title) => setDraft((current) => ({ ...current, title }))}
          maxLength={120}
        />
        <ChipRow
          testIDPrefix="layout-view"
          value={view}
          options={locatorViews}
          onChange={(value) => {
            const next = locatorView(value)
            setView(next)
            setSelected(draft.sections.findIndex((row) => sectionView(row) === next))
            router.setParams({ view: next })
          }}
        />
        <Label>
          {locatorViews.find((option) => option.value === view)?.label} · tap a location to edit it
        </Label>
        <View
          style={{
            width: "100%",
            aspectRatio: 1060 / 735,
            backgroundColor: colors.surfaceSecondary,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          {draft.sections.map(
            (row, index) =>
              sectionView(row) === view && (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${row.code}`}
                  onPress={() => setSelected(index)}
                  style={{
                    position: "absolute",
                    left: `${(row.x / 1060) * 100}%`,
                    top: `${(row.y / 735) * 100}%`,
                    width: `${(row.width / 1060) * 100}%`,
                    height: `${(row.height / 735) * 100}%`,
                    borderWidth: index === selected ? 3 : 1,
                    borderColor: /^#[a-fA-F0-9]{6}$/.test(row.color) ? row.color : colors.border,
                    backgroundColor: colors.surfaceTertiary,
                    padding: 5,
                    overflow: "hidden",
                  }}
                >
                  <Icon
                    name={
                      row.kind === "container"
                        ? "shipping-pallet"
                        : row.kind === "yard"
                          ? "map-marker"
                          : "view-column"
                    }
                    size={14}
                    color={row.color}
                  />
                  <Label>{row.name || row.code}</Label>
                  <Body style={{ fontSize: 10 }}>{row.area}</Body>
                </Pressable>
              ),
          )}
        </View>
        <View onLayout={(event) => setDetailY(event.nativeEvent.layout.y)}>
          <ChipRow
            testIDPrefix="layout-section"
            value={String(selected)}
            onChange={(value) => setSelected(Number(value))}
            options={draft.sections.flatMap((row, index) =>
              sectionView(row) === view ? [{ value: String(index), label: row.code }] : [],
            )}
          />
        </View>
        <Row style={{ flexWrap: "wrap" }}>
          <Button
            title="Add rack"
            icon="plus"
            variant="secondary"
            disabled={draft.sections.length >= 50}
            onPress={() => add("rack")}
          />
          <Button
            testID="layout-add-container"
            title="Add container"
            icon="plus"
            variant="secondary"
            disabled={draft.sections.length >= 50}
            onPress={() => add("container")}
          />
          <Button
            testID="layout-add-storeroom"
            title="Add storeroom area"
            icon="plus"
            variant="secondary"
            disabled={draft.sections.length >= 50}
            onPress={() => add("storeroom")}
          />
          <Button
            testID="layout-add-yard"
            title="Add yard"
            icon="plus"
            variant="secondary"
            disabled={draft.sections.length >= 50}
            onPress={() => add("yard")}
          />
        </Row>
        {!!layout.container_presets?.some(
          (code) => !draft.sections.some((section) => section.code === code),
        ) && (
          <Button
            testID="layout-sis-container-set"
            title="Add SIS container set"
            variant="secondary"
            onPress={addPreset}
          />
        )}
        {section && (
          <Card style={{ gap: spacing.md }}>
            <H3>{section.code}</H3>
            {layout.warehouse_id === "QLD" && section.code === "SEC4" && (
              <Button
                title="Use SEC4 revision 02"
                variant="secondary"
                onPress={() => {
                  update({
                    bays_per_level: [10, 6, 14, 14],
                    first_bay_per_level: [5, 5, 1, 1],
                    spanning_bays: [11, 12, 13, 14].map((bay) => ({ level: 1, bay, span: 2 })),
                  })
                  setCounts((current) => ({ ...current, [selected]: "10, 6, 14, 14" }))
                }}
              />
            )}
            {!!section.first_bay_per_level?.length && (
              <Body>
                Starting bays (bottom to top): {section.first_bay_per_level.join(" / ")}. Tall bays:{" "}
                {section.spanning_bays
                  ?.map(
                    (position) =>
                      `L${position.level}-B${String(position.bay).padStart(2, "0")} spans ${position.span} levels`,
                  )
                  .join(", ") || "none"}
                .
              </Body>
            )}
            <ChipRow
              testIDPrefix="layout-kind"
              value={section.kind || "rack"}
              options={[
                { value: "rack", label: "Rack" },
                { value: "container", label: "Container" },
                { value: "yard", label: "Yard" },
                { value: "storeroom", label: "Storeroom" },
              ]}
              onChange={(kind) => {
                const bays = kind === "yard" ? [section.bays_per_level[0]] : section.bays_per_level
                setCounts((current) => ({ ...current, [selected]: bays.join(", ") }))
                setView(sectionView({ kind }))
                update({ kind, bays_per_level: bays, first_bay_per_level: [], spanning_bays: [] })
              }}
            />
            <TermEditor
              label="Section nicknames"
              values={section.aliases || []}
              onChange={(aliases) => update({ aliases })}
            />
            <Field
              testID="section-nickname-input"
              label="Nickname / display name"
              value={section.name || ""}
              onChangeText={(name) => update({ name })}
              placeholder={
                section.kind === "yard" ? "Yard / outdoor storage" : "Container name or rack label"
              }
              maxLength={120}
            />
            {section.kind === "container" && (
              <Field
                label="Container size / description"
                value={section.size || ""}
                onChangeText={(size) => update({ size })}
                placeholder="20 ft, 40 ft, refrigerated…"
                maxLength={60}
              />
            )}
            <Field
              label={section.kind && section.kind !== "rack" ? "Location ID" : "Section code"}
              value={section.code}
              onChangeText={(code) => update({ code: code.toUpperCase() })}
              autoCapitalize="characters"
              placeholder="SEC5"
            />
            <Field
              label="Area / purpose"
              value={section.area}
              onChangeText={(area) => update({ area })}
              placeholder="Operations or Consumables"
              maxLength={80}
            />
            <Field
              label="Aisle / access label"
              value={section.aisle || ""}
              onChangeText={(aisle) => update({ aisle })}
              maxLength={100}
            />
            <Field
              label={
                section.kind === "yard"
                  ? "Number of yard positions"
                  : "Positions on each level, bottom to top"
              }
              value={counts[selected] ?? section.bays_per_level?.join(", ") ?? ""}
              placeholder="10, 6, 14, 14"
              onChangeText={(value) => {
                setCounts((current) => ({ ...current, [selected]: value }))
                if (/^\d+(\s*,\s*\d+)*$/.test(value.trim()))
                  update({ bays_per_level: value.split(",").map(Number) })
              }}
            />
            <Body>
              {section.kind && section.kind !== "rack"
                ? "Use 1 for the whole container or yard as one storage location. Add positions to divide it: yard positions use -P01; container shelves use -L1-B01. Changing the position count can leave previous locations outside the plan; their contents stay put until you relocate them."
                : "One number per level. For example 8, 8, 14, 14 creates four levels. Rack bay codes are padded automatically: B01, B02… B10."}
            </Body>
            <ChipRow
              testIDPrefix="layout-orientation"
              value={section.orientation || "horizontal"}
              onChange={(orientation) => update({ orientation })}
              options={[
                { value: "horizontal", label: "Horizontal" },
                { value: "vertical", label: "Vertical" },
              ]}
            />
            <Label>Move increment (map units)</Label>
            <ChipRow
              testIDPrefix="layout-step"
              value={step}
              onChange={setStep}
              options={[1, 5, 10, 20].map((value) => ({
                value: String(value),
                label: String(value),
              }))}
            />
            <Label>Position</Label>
            <Row style={{ flexWrap: "wrap" }}>
              <Button title="Left" variant="secondary" onPress={() => move(-Number(step), 0)} />
              <Button title="Right" variant="secondary" onPress={() => move(Number(step), 0)} />
              <Button title="Up" variant="secondary" onPress={() => move(0, -Number(step))} />
              <Button title="Down" variant="secondary" onPress={() => move(0, Number(step))} />
            </Row>
            {(
              [
                ["x", "Left position (%)", 1060],
                ["y", "Top position (%)", 735],
                ["width", "Width (%)", 1060],
                ["height", "Height (%)", 735],
              ] as const
            ).map(([key, label, extent]) => (
              <Field
                key={key}
                label={label}
                keyboardType="decimal-pad"
                value={String(Math.round((section[key] / extent) * 10000) / 100)}
                onChangeText={(value) => {
                  if (
                    /^\d+(\.\d*)?$/.test(value) &&
                    Number(value) <= 100 &&
                    (key === "x" || key === "y" || Number(value) > 0)
                  ) {
                    const size = (Number(value) / 100) * extent
                    update(
                      key === "width"
                        ? { width: size, x: Math.min(section.x, 1060 - size) }
                        : key === "height"
                          ? { height: size, y: Math.min(section.y, 735 - size) }
                          : {
                              [key]: Math.min(
                                size,
                                extent - (key === "x" ? section.width : section.height),
                              ),
                            },
                    )
                  }
                }}
              />
            ))}
            <Row style={{ flexWrap: "wrap" }}>
              <Button
                title="Centre horizontally"
                variant="secondary"
                onPress={() => update({ x: (1060 - section.width) / 2 })}
              />
              <Button
                title="Centre vertically"
                variant="secondary"
                onPress={() => update({ y: (735 - section.height) / 2 })}
              />
            </Row>
            <Field
              label="Section colour (hex)"
              value={section.color}
              onChangeText={(color) => update({ color })}
              maxLength={7}
            />
            <Button
              title="Remove section from plan"
              variant="ghost"
              disabled={draft.sections.length === 1}
              onPress={() => {
                const remaining = draft.sections.filter((_, index) => index !== selected)
                setDraft((current) => ({ ...current, sections: remaining }))
                setCounts({})
                setSelected(remaining.findIndex((row) => sectionView(row) === view))
              }}
            />
          </Card>
        )}
        <Body>
          Removing a position from the drawing does not delete or relocate its contents. Old
          locations remain available for review; move their contents before archiving them.
          Publishing cannot overwrite a newer layout revision.
        </Body>
        <Button
          title={`Save layout & set up bins · revision ${draft.revision + 1}`}
          icon="content-save"
          loading={busy}
          disabled={!dirty || busy}
          onPress={() => {
            void save()
          }}
        />
        <Sheet
          visible={confirmSave}
          testID="layout-removal-confirmation"
          onClose={() => {
            if (!busy) setConfirmSave(false)
          }}
        >
          <H3>Confirm removal from the warehouse map</H3>
          <Body>
            {removedCodes.length} locations will disappear from this drawing. Existing bin records,
            stock and equipment are retained.
          </Body>
          <Body>
            {removedCodes.slice(0, 8).join(", ")}
            {removedCodes.length > 8 ? "…" : ""}
          </Body>
          <Field
            testID="layout-removal-warehouse"
            label={`Type ${warehouseLabel(layout.warehouse_id)} to confirm`}
            value={confirmWarehouse}
            onChangeText={setConfirmWarehouse}
            editable={!busy}
            autoCapitalize="characters"
          />
          <Field
            testID="layout-removal-reason"
            label="Reason (required)"
            value={removalReason}
            onChangeText={setRemovalReason}
            editable={!busy}
            maxLength={500}
          />
          <Button
            testID="layout-removal-confirm"
            title="Confirm changes and save"
            variant="danger"
            loading={busy}
            disabled={
              confirmWarehouse.trim() !== warehouseLabel(layout.warehouse_id) || removalReason.trim().length < 3
            }
            onPress={() => {
              void save(true)
            }}
          />
          <Button
            title="Cancel"
            variant="ghost"
            disabled={busy}
            onPress={() => setConfirmSave(false)}
          />
        </Sheet>
        <Button
          title="Reload saved layout"
          variant="ghost"
          disabled={busy}
          onPress={() => {
            setDraft(JSON.parse(JSON.stringify(layout)))
            setCounts({})
            setSelected(layout.sections.findIndex((row) => sectionView(row) === view))
          }}
        />
      </ScrollView>
      <View
        style={{
          position: "absolute",
          bottom: insets.bottom + 8,
          left: 8,
          right: 8,
          alignItems: "center",
        }}
      >
        <View
          testID="layout-toolbar"
          style={{
            width: "100%",
            maxWidth: 1034,
            backgroundColor: colors.surfaceSecondary,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 8,
            gap: 6,
          }}
        >
          <Row style={{ justifyContent: "space-between", gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Label>
                {section?.name || section?.code || "Select an area"} · {dirty ? "Unsaved" : "Saved"}
              </Label>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Return to map"
              onPress={() => scroll.current?.scrollTo({ y: 0, animated: true })}
              style={{ padding: 8 }}
            >
              <Icon name="map-outline" size={20} color={colors.onSurface} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Selected area settings"
              onPress={() => scroll.current?.scrollTo({ y: detailY, animated: true })}
              style={{ padding: 8 }}
            >
              <Icon name="cog-outline" size={20} color={colors.onSurface} />
            </Pressable>
          </Row>
          <Row style={{ gap: 4, flexWrap: "wrap" }}>
            {(
              [
                [-1, 0, "arrow-left", "Left"],
                [0, -1, "arrow-up", "Up"],
                [0, 1, "arrow-down", "Down"],
                [1, 0, "arrow-right", "Right"],
              ] as const
            ).map(([x, y, icon, title]) => (
              <Pressable
                key={title}
                testID={`layout-quick-${title.toLowerCase()}`}
                accessibilityRole="button"
                accessibilityLabel={`Move ${title.toLowerCase()}`}
                disabled={!section || busy}
                onPress={() => move(x * (Number(step) || 10), y * (Number(step) || 10))}
                style={{
                  padding: 10,
                  borderWidth: 1,
                  borderColor: colors.border,
                  opacity: !section || busy ? 0.4 : 1,
                }}
              >
                <Icon name={icon} size={20} color={colors.onSurface} />
              </Pressable>
            ))}
            {(
              [
                ["undo", "Undo", canUndo, undo],
                ["redo", "Redo", canRedo, redo],
              ] as const
            ).map(([icon, label, enabled, action]) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityLabel={label}
                disabled={!enabled || busy}
                onPress={() => {
                  action()
                  setCounts({})
                }}
                style={{ padding: 10, opacity: !enabled || busy ? 0.4 : 1 }}
              >
                <Icon name={icon} size={20} color={colors.onSurface} />
              </Pressable>
            ))}
            <Pressable
              testID="layout-quick-save"
              accessibilityRole="button"
              accessibilityLabel="Save layout"
              disabled={!dirty || busy}
              onPress={() => {
                void save()
              }}
              style={{
                minHeight: 42,
                paddingHorizontal: 10,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.selection,
                opacity: !dirty || busy ? 0.4 : 1,
              }}
            >
              <Body style={{ fontSize: 13, fontWeight: "700" }}>{busy ? "Saving…" : "Save"}</Body>
            </Pressable>
          </Row>
        </View>
      </View>
    </View>
  )
}
