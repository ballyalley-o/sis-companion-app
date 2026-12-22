import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react"
import { PanResponder, Pressable, ScrollView, Text, View } from "react-native"
import { Body, useToast } from "component/ui"
import { useTheme } from "design/theme"
import { bayNumbers, baySpan, binCode, type MapSection } from "lib/tool/warehouse-map"
import type { StorageBin, StoragePlan, StorageRecord } from "feature/storage/model/type"

export function StorageRack({
  section,
  bins,
  records,
  onPlan,
}: {
  section: MapSection
  bins: StorageBin[]
  records: StorageRecord[]
  onPlan: (plan: StoragePlan) => void
}) {
  const { colors } = useTheme(),
    toast = useToast()
  const content = useRef<ComponentRef<typeof View>>(null),
    drag = useRef<StorageRecord | null>(null)
  const origin = useRef({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [dragLabel, setDragLabel] = useState(""),
    [point, setPoint] = useState({ x: 0, y: 0 })
  const cells = Array.from(
    { length: section.levels },
    (_, index) => section.levels - index,
  ).flatMap((level) =>
    bayNumbers(section, level).map((bay) => ({
      code: binCode(section, level, bay),
      x: 12 + (bay - 1) * 112,
      y: (section.levels - level - baySpan(section, level, bay) + 1) * 112 + 12,
      height: baySpan(section, level, bay) * 112 - 12,
    })),
  )
  const finish = (x: number, y: number) => {
    const source = drag.current
    drag.current = null
    setDragging(false)
    if (!source) return
    const cell = cells.find(
      (cell) => x >= cell.x && x < cell.x + 104 && y >= cell.y && y < cell.y + cell.height,
    )
    const target = bins.find((bin) => bin.code === cell?.code)
    if (!target || target.id === source.bin_id) return
    if (
      (target.content_count || 0) >
        (target.allow_multiple_storage ? target.pallet_count || 0 : 0) ||
      (!target.allow_multiple_storage &&
        records.some((record) => record.status === "stored" && record.bin_id === target.id))
    ) {
      toast("Choose a clear bin; occupied locations cannot be swapped", "error")
      return
    }
    onPlan({ record: source, destination: target.id, action: "move" })
  }
  const latest = useRef({ finish })
  useEffect(() => {
    latest.current = { finish }
  })
  const responder = useMemo(
    () =>
      // PanResponder registers callbacks here; it does not execute their ref reads during render.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onMoveShouldSetPanResponder: () => !!drag.current,
        onPanResponderMove: (_, gesture) =>
          setPoint({ x: gesture.moveX - origin.current.x, y: gesture.moveY - origin.current.y }),
        onPanResponderRelease: (_, gesture) =>
          latest.current.finish(gesture.moveX - origin.current.x, gesture.moveY - origin.current.y),
        onPanResponderTerminate: () => {
          drag.current = null
          setDragging(false)
        },
      }),
    [],
  )
  return (
    <View style={{ gap: 8 }}>
      <Body>
        Hold a stored pallet, then drag it to a clear bin. Dropping only opens a draft. You can also
        tap a pallet to choose its destination.
      </Body>
      <ScrollView horizontal scrollEnabled={!dragging}>
        <View
          ref={content}
          {...responder.panHandlers}
          style={{
            width: Math.max(248, section.bays * 112 + 24),
            height: section.levels * 112 + 24,
          }}
        >
          {cells.map((cell) => {
            const bin = bins.find((bin) => bin.code === cell.code),
              record = records.find(
                (record) => record.status === "stored" && record.bin_id === bin?.id,
              )
            const occupied = !!record || (bin?.content_count || 0) > 0
            return (
              <Pressable
                key={cell.code}
                testID={`storage-rack-${cell.code}`}
                accessibilityRole="button"
                accessibilityLabel={`${cell.code}, ${record?.reference || (occupied ? "occupied" : "clear")}`}
                disabled={!bin || (!record && occupied)}
                delayLongPress={350}
                onLongPress={() => {
                  if (!record) return
                  content.current?.measureInWindow((x, y) => {
                    origin.current = { x, y }
                    drag.current = record
                    setDragLabel(record.reference)
                    setPoint({ x: cell.x, y: cell.y })
                    setDragging(true)
                  })
                }}
                onPress={() => {
                  if (drag.current) {
                    drag.current = null
                    setDragging(false)
                    return
                  }
                  onPlan(record ? { record, action: "move" } : { destination: bin?.id })
                }}
                style={{
                  position: "absolute",
                  left: cell.x,
                  top: cell.y,
                  width: 104,
                  height: cell.height,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: record ? colors.surface : colors.surfaceSecondary,
                  opacity: occupied && !record ? 0.45 : 1,
                  padding: 4,
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <Text style={{ fontSize: 12, color: colors.onSurface, fontWeight: "700" }}>
                  {cell.code}
                </Text>
                <Text style={{ fontSize: 12, color: colors.onSurface }}>
                  {record?.reference || (occupied ? "Occupied" : "Clear")}
                </Text>
              </Pressable>
            )
          })}
          {dragging && (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: point.x - 30,
                top: point.y - 25,
                width: 100,
                padding: 8,
                backgroundColor: colors.surface,
                borderColor: colors.onSurface,
                borderWidth: 2,
              }}
            >
              <Text style={{ color: colors.onSurface }}>{dragLabel}</Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  )
}
