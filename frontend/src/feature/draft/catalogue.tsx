import { Body, Button, H3, IconButton, Label, Row, useToast } from "component/ui"
import { spacing, useDensity, useTheme } from "design/theme"
import { uid } from "lib/api"
import { useEffect, useState } from "react"
import { Pressable, View } from "react-native"
import { useAuth } from "state/auth"
import { storage } from "util/storage"

type Entry<T> = { id: string; title: string; value: T; note?: string }
type DraftOption = { id: string; title: string; note?: string }

export function useCatalogueDraft<T>(kind: "equipment" | "tool" | "consumable", warehouse: string) {
  const { user } = useAuth()
  const key = user ? `catalogue-draft:${user.id}:${warehouse}:${kind}` : null
  const [state, setState] = useState<{
    key: string
    entries: Entry<T>[]
    imported: string[]
  } | null>(null)
  const [selection, setSelection] = useState<{ key: string; id: string } | null>(null)
  const [writing, setWriting] = useState(false)
  const toast = useToast()

  useEffect(() => {
    let active = true
    if (key)
      void storage.getItem<string>(key, "").then((raw) => {
        if (!active) return
        try {
          const parsed = raw ? JSON.parse(raw) : null
          const entries = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.entries)
            ? parsed.entries
            : parsed
            ? [{ id: uid(), title: "Previous draft", value: parsed }]
            : []
          setState({ key, entries, imported: parsed?.imported ?? [] })
        } catch {
          toast("The saved drafts could not be read", "error")
        }
      })
    return () => {
      active = false
    }
  }, [key])

  const entries = state?.key === key ? state?.entries ?? [] : []
  const imported = state?.key === key ? state?.imported ?? [] : []
  const selected = selection?.key === key ? selection?.id : undefined
  const current = entries.find((entry) => entry.id === selected)
  const ready = !!key && state?.key === key
  const persist = async (next: Entry<T>[], nextImported = imported) => {
    if (!key || !ready || writing) return false
    setWriting(true)
    try {
      const raw = JSON.stringify({ entries: next, imported: nextImported })
      await storage.setItem(key, raw)
      if ((await storage.getItem<string>(key, "")) !== raw) {
        toast("Drafts could not be saved on this device", "error")
        return false
      }
      setState({ key, entries: next, imported: nextImported })
      return true
    } finally {
      setWriting(false)
    }
  }
  const save = async (value: T, title: string, separate = false) => {
    if (!key) return
    const id = !separate && current ? current.id : uid()
    const entry = {
      id,
      title: title.trim() || "Untitled draft",
      value,
      note: !separate ? current?.note : undefined,
    }
    const next =
      !separate && current
        ? entries.map((row) => (row.id === id ? entry : row))
        : [entry, ...entries]
    if (await persist(next)) {
      setSelection({ key, id })
      toast("Draft saved")
    }
  }
  const load = (id: string) => {
    const entry = entries.find((row) => row.id === id)
    if (!key || !entry) return
    setSelection({ key, id })
    return entry.value
  }
  const deleteDraft = async (id: string) => {
    if (!current || current.id !== id) return false
    const removed = await persist(entries.filter((row) => row.id !== id))
    if (removed) {
      setSelection(null)
      toast("Draft deleted")
    }
    return removed
  }
  const clear = () => {
    if (current) void persist(entries.filter((row) => row.id !== current.id))
  }
  const addBatch = async (batch: Entry<T>[]) => {
    const existing = new Set([...imported, ...entries.map((row) => row.id)])
    const additions = batch.filter((row) => !existing.has(row.id))
    if (!additions.length) {
      toast("This stocktake batch was already added")
      return
    }
    if (await persist([...entries, ...additions], [...imported, ...additions.map((row) => row.id)]))
      toast("Stocktake drafts added for review")
  }
  return {
    drafts: entries,
    current,
    ready,
    writing,
    save,
    load,
    clear,
    deleteDraft,
    addBatch,
    reset: () => setSelection(null),
  }
}

export function DraftControls({
  children,
  heading,
  hidden,
  panel,
  onInset,
  dirty,
  onNew,
  onDelete,
  drafts = [],
  current,
  busy,
  onSave,
  onResume,
  onImport,
}: {
  children: React.ReactNode
  heading: string
  hidden?: boolean
  panel?: boolean
  onInset?: (size: number) => void
  dirty?: boolean
  onDelete: (id: string) => Promise<boolean>
  onNew: () => void
  drafts?: DraftOption[]
  current?: DraftOption
  busy?: boolean
  onSave: (separate?: boolean) => void
  onResume: (id: string) => void
  onImport?: () => void
}) {
  const [width, setWidth] = useState(0)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const { colors } = useTheme()
  const density = useDensity()
  const wide = width >= 580
  const tabWidth = 38
  useEffect(() => onInset?.(wide && !hidden ? tabWidth : 0), [wide, hidden, onInset])
  const tabs = [{ id: "", title: "New" }, ...drafts]
  function select(id: string) {
    setPending(null)
    if (id) onResume(id)
    else onNew()
  }
  const capacity = wide ? 3 : Math.max(1, Math.min(3, Math.floor((width - 156) / 78)))
  const active = drafts.findIndex((entry) => entry.id === current?.id)
  const [page, setPage] = useState(0)
  useEffect(
    () => setPage(Math.max(0, Math.floor(active / capacity))),
    [active, capacity, current?.id]
  )
  const last = Math.max(0, Math.ceil(drafts.length / capacity) - 1)
  const start = Math.min(page, last) * capacity
  function arrow(next: boolean) {
    if (!last) return null
    return (
      <View
        style={{
          width: wide ? tabWidth : 40,
          height: wide ? 32 : 42,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <IconButton
          compact
          testID={next ? "draft-next" : "draft-previous"}
          label={next ? "Next drafts" : "Previous drafts"}
          icon={
            wide ? (next ? "chevron-down" : "chevron-up") : next ? "chevron-right" : "chevron-left"
          }
          disabled={next ? page >= last : start === 0}
          onPress={() => setPage(start / capacity + (next ? 1 : -1))}
        />
      </View>
    )
  }
  function tab(entry: DraftOption, index: number) {
    const selected = entry.id === (current?.id || "")
    const label = index ? `Draft ${index}` : "New +"
    const title = index ? `${label} · ${entry.title}` : "New draft"
    return (
      <Pressable
        key={entry.id}
        ref={(node) => {
          if (node && "setAttribute" in node && typeof node.setAttribute === "function")
            node.setAttribute("title", title)
        }}
        testID={`draft-tab-${index}`}
        accessibilityRole="tab"
        accessibilityLabel={title}
        accessibilityState={{ selected }}
        disabled={busy}
        onPress={() => {
          setDeleting(null)
          if (selected && index) return
          if (dirty) setPending(entry.id)
          else select(entry.id)
        }}
        style={({ pressed }) => ({
          justifyContent: "center",
          alignItems: "center",
          width: wide ? tabWidth : index ? 78 : 62,
          flexShrink: wide ? 0 : 1,
          height: wide ? 86 : 42,
          borderWidth: 1,
          borderColor: colors.border,
          ...(selected &&
            (wide
              ? { borderLeftWidth: 3, borderLeftColor: colors.brandPrimary }
              : { borderTopWidth: 3, borderTopColor: colors.brandPrimary })),
          borderTopLeftRadius: 5,
          borderTopRightRadius: wide ? 0 : 5,
          borderBottomLeftRadius: wide ? 5 : 0,
          backgroundColor: pressed || selected ? colors.surfaceSecondary : colors.surfaceTertiary,
        })}
      >
        <Body
          style={{
            fontSize: 13,
            fontWeight: selected ? "700" : "500",
            color: selected ? colors.onSurface : colors.muted,
            textAlign: "center",
            width: wide ? 82 : undefined,
            transform: [{ rotate: wide ? "-90deg" : "0deg" }],
          }}
        >
          {label}
        </Body>
      </Pressable>
    )
  }
  const rail = !hidden && (
    <View style={{ flexDirection: wide ? "column" : "row", gap: 2, marginTop: wide ? 10 : 0 }}>
      {tab(tabs[0], 0)}
      {arrow(false)}
      {drafts.slice(start, start + capacity).map((entry, i) => tab(entry, start + i + 1))}
      {arrow(true)}
    </View>
  )
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{
        flexDirection: wide ? "row" : "column",
        alignItems: wide ? "flex-start" : "stretch",
      }}
    >
      {rail}
      <View
        style={[
          { minWidth: 0, gap: spacing.sm },
          wide && { flex: 1 },
          panel && {
            padding: density.inset,
            borderWidth: 1,
            borderRadius: 3,
            borderColor: colors.border,
            backgroundColor: colors.surfaceSecondary,
          },
        ]}
      >
        {(!hidden || panel) && (
          <Row style={{ gap: 5, flexWrap: "wrap" }}>
            <View style={{ flex: 1, minWidth: 132 }}>
              <H3>{heading}</H3>
              {current && <Body style={{ fontSize: 13 }}>{current.title}</Body>}
            </View>
            {!hidden && (
              <Row style={{ gap: 5, marginLeft: "auto" }}>
                {current && (
                  <IconButton
                    compact={wide}
                    icon="trash-can-outline"
                    label="Delete draft"
                    testID="delete-draft"
                    disabled={busy}
                    onPress={() => {
                      setPending(null)
                      setDeleting(current.id)
                    }}
                  />
                )}
                {onImport && (
                  <IconButton
                    compact={wide}
                    icon="file-import-outline"
                    testID="import-drafts"
                    label="Add V71 / R23 drafts"
                    disabled={busy}
                    onPress={onImport}
                  />
                )}
                {current && (
                  <IconButton
                    compact={wide}
                    icon="content-copy"
                    label="Save as new"
                    disabled={busy}
                    onPress={() => onSave(true)}
                  />
                )}
                <IconButton
                  icon="content-save-outline"
                  label={current ? "Update draft" : "Save draft"}
                  testID="save-draft"
                  disabled={busy}
                  onPress={() => onSave()}
                />
              </Row>
            )}
          </Row>
        )}
        {current && deleting === current.id && (
          <View style={{ gap: 8, padding: 10, backgroundColor: colors.surfaceTertiary }}>
            <Body>Delete “{current.title}” and any unsaved changes? This cannot be undone.</Body>
            <Row style={{ flexWrap: "wrap" }}>
              <Button
                compact
                title="Cancel"
                disabled={busy}
                variant="secondary"
                onPress={() => setDeleting(null)}
              />
              <Button
                compact
                title="Delete draft"
                testID="confirm-delete-draft"
                variant="danger"
                disabled={busy}
                onPress={async () => {
                  if (await onDelete(current.id)) {
                    setDeleting(null)
                    onNew()
                  }
                }}
              />
            </Row>
          </View>
        )}
        {pending !== null && (
          <View style={{ gap: 6, padding: 8, backgroundColor: colors.surfaceTertiary }}>
            <Body>Discard unsaved changes? Cancel to save them first.</Body>
            <Row style={{ flexWrap: "wrap" }}>
              <Button compact title="Cancel" variant="secondary" onPress={() => setPending(null)} />
              <Button
                compact
                title="Discard changes"
                disabled={busy}
                onPress={() => select(pending)}
              />
            </Row>
          </View>
        )}
        {!!current?.note && <Label>{current.note}</Label>}
        {children}
      </View>
    </View>
  )
}
