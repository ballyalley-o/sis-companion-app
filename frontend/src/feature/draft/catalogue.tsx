import { Body, Button, H3, Icon, IconButton, Label, Row, useToast } from "component/ui"
import { useReducedMotion } from "design/motion"
import { motion, spacing, useTheme } from "design/theme"
import { uid } from "lib/api"
import { useEffect, useState } from "react"
import { Animated, Pressable, ScrollView, View } from "react-native"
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
    if (await persist([entry, ...entries.filter((row) => row.id !== id)])) {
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
    addBatch,
    reset: () => setSelection(null),
  }
}

export function DraftControls({
  children,
  heading,
  hidden,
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
  drafts?: DraftOption[]
  current?: DraftOption
  busy?: boolean
  onSave: (separate?: boolean) => void
  onResume: (id: string) => void
  onImport?: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [width, setWidth] = useState(0)
  const [progress] = useState(() => new Animated.Value(0))
  const reduced = useReducedMotion()
  const { colors } = useTheme()
  const wide = width >= 680
  useEffect(() => {
    const slide = Animated.timing(progress, {
      toValue: expanded ? 1 : 0,
      duration: reduced ? 0 : expanded ? motion.enter : motion.exit,
      useNativeDriver: false,
    })
    slide.start()
    return () => slide.stop()
  }, [expanded, progress, reduced])

  if (hidden) return <>{children}</>
  const folder = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Drafts (${drafts.length})`}
      accessibilityState={{ expanded }}
      testID="draft-folder"
      onPress={() => setExpanded(!expanded)}
      style={{
        alignItems: "center",
        justifyContent: "center",
        flexDirection: wide ? "column" : "row",
        minHeight: 40,
        minWidth: 40,
        gap: 4,
        padding: 6,
        backgroundColor: colors.surfaceTertiary,
      }}
    >
      <Icon
        name={expanded ? "folder-open-outline" : "folder-outline"}
        color={colors.onSurface}
        size={20}
      />
      <Label>{drafts.length}</Label>
    </Pressable>
  )
  const list = (
    <ScrollView
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      style={{ maxHeight: wide ? 420 : 240 }}
    >
      {!drafts.length && <Body style={{ padding: 10 }}>No saved drafts yet.</Body>}
      {drafts.map((entry) => (
        <Pressable
          key={entry.id}
          accessibilityRole="button"
          accessibilityState={{ selected: current?.id === entry.id }}
          disabled={busy}
          onPress={() => {
            onResume(entry.id)
            setExpanded(false)
          }}
          style={({ pressed }) => ({
            padding: 10,
            gap: 3,
            borderBottomWidth: 1,
            borderColor: colors.divider,
            backgroundColor:
              pressed || current?.id === entry.id
                ? colors.surfaceTertiary
                : colors.surfaceSecondary,
          })}
        >
          <Body style={{ fontWeight: "700" }}>{entry.title}</Body>
          {!!entry.note && <Label>{entry.note}</Label>}
        </Pressable>
      ))}
      {onImport && (
        <Button
          compact
          title="Add V71 / R23 drafts"
          variant="ghost"
          disabled={busy}
          onPress={onImport}
        />
      )}
    </ScrollView>
  )
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: "row", gap: spacing.sm }}
    >
      {wide && (
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          {folder}
          <Animated.View
            style={{
              width: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 224] }),
              overflow: "hidden",
            }}
          >
            {expanded && (
              <View style={{ width: 224, borderWidth: 1, borderColor: colors.divider }}>
                <Label style={{ padding: 10 }}>Saved drafts</Label>
                {list}
              </View>
            )}
          </Animated.View>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: spacing.md }}>
        <Row style={{ gap: spacing.sm }}>
          {!wide && folder}
          <View style={{ flex: 1, minWidth: 0 }}>
            <H3>{heading}</H3>
          </View>
          {current && (
            <IconButton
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
        {!wide && expanded && list}
        {!!current && (
          <Label>
            Draft · {current.title}
            {current.note ? ` · ${current.note}` : ""}
          </Label>
        )}
        {children}
      </View>
    </View>
  )
}
