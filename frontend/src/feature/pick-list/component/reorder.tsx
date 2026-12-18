import { useCallback, useMemo, useRef, useState, type ReactNode } from "react"
import { PanResponder, Platform, View } from "react-native"
import { Body, Button, Icon, Row } from "component/ui"
import { useTheme } from "design/theme"
import { dropIndex, moveLine } from "feature/pick-list/model/reorder"
export function ReorderList<T>({
  items,
  onChange,
  render,
}: {
  items: T[]
  onChange: (items: T[]) => void
  render: (item: T, index: number) => ReactNode
}) {
  const { colors } = useTheme()
  const positions = useRef<{ y: number; height: number }[]>([])
  const dragging = useRef<{ from: number; to: number } | null>(null)
  const [target, setTarget] = useState<number | null>(null)
  const drop = useCallback(() => {
    const value = dragging.current
    dragging.current = null
    setTarget(null)
    if (value) onChange(moveLine(items, value.from, value.to))
  }, [items, onChange])
  const start = useCallback((index: number) => {
    dragging.current = { from: index, to: index }
    setTarget(index)
  }, [])
  const move = useCallback(
    (dy: number) => {
      if (dragging.current) {
        const to = dropIndex(positions.current.slice(0, items.length), dragging.current.from, dy)
        dragging.current.to = to
        setTarget(to)
      }
    },
    [items.length],
  )
  const cancel = useCallback(() => {
    dragging.current = null
    setTarget(null)
  }, [])
  return (
    <View style={{ gap: 8 }} testID="pick-reorder-list">
      <Body>
        Drag the handle to reorder items. Up/Down also works. Save form to keep this order; printing
        uses the order shown.
      </Body>
      {items.map((item, index) => (
        <View
          key={index}
          testID={`pick-line-${index}`}
          onLayout={(event) => {
            positions.current[index] = event.nativeEvent.layout
          }}
          style={{
            borderWidth: 1,
            borderColor: target === index ? colors.onSurface : colors.border,
            padding: 8,
            gap: 6,
          }}
        >
          <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <DragHandle
              index={index}
              count={items.length}
              onStart={start}
              onMove={move}
              onDrop={drop}
              onCancel={cancel}
            />
            <Row>
              <Button
                testID={`pick-up-${index}`}
                title="Up"
                variant="ghost"
                disabled={index === 0}
                onPress={() => onChange(moveLine(items, index, index - 1))}
              />
              <Button
                testID={`pick-down-${index}`}
                title="Down"
                variant="ghost"
                disabled={index === items.length - 1}
                onPress={() => onChange(moveLine(items, index, index + 1))}
              />
            </Row>
          </Row>
          {render(item, index)}
        </View>
      ))}
    </View>
  )
}
function DragHandle(props: {
  index: number
  count: number
  onStart: (index: number) => void
  onMove: (dy: number) => void
  onDrop: () => void
  onCancel: () => void
}) {
  const { index, onStart, onMove, onDrop, onCancel } = props
  const { colors } = useTheme()
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => onStart(index),
        onPanResponderMove: (_, gesture) => onMove(gesture.dy),
        onPanResponderRelease: () => onDrop(),
        onPanResponderTerminate: () => onCancel(),
        onPanResponderTerminationRequest: () => false,
      }),
    [index, onStart, onMove, onDrop, onCancel],
  )
  return (
    <View
      {...responder.panHandlers}
      testID={`pick-drag-${props.index}`}
      accessibilityLabel={`Drag item ${props.index + 1} of ${props.count} to reorder`}
      style={{
        flexDirection: "row",
        gap: 8,
        minHeight: 44,
        paddingHorizontal: 8,
        alignItems: "center",
        ...(Platform.OS === "web" ? { touchAction: "none", cursor: "grab" as const } : {}),
      }}
    >
      <Icon name="drag-horizontal" size={24} color={colors.onSurface} />
      <Body>Move item {props.index + 1}</Body>
    </View>
  )
}
