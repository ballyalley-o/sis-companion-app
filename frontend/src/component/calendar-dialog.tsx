import { type ReactNode } from "react"
import { Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native"
import { Sheet } from "component/ui"
import { useTheme } from "design/theme"

import { calendarPosition, type Position } from "feature/date/model/position"
export function CalendarDialog({
  visible,
  onClose,
  position,
  children,
}: {
  visible: boolean
  onClose: () => void
  position: Position
  children: ReactNode
}) {
  const { width, height } = useWindowDimensions()
  const { colors } = useTheme()
  if (Platform.OS !== "web" || width < 900)
    return (
      <Sheet visible={visible} onClose={onClose} testID="calendar-picker">
        {children}
      </Sheet>
    )
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1 }}>
        <Pressable
          accessibilityLabel="Close calendar"
          onPress={onClose}
          style={{ position: "absolute", inset: 0 }}
        />
        <View
          testID="calendar-picker"
          accessibilityViewIsModal
          style={{
            position: "absolute",
            ...calendarPosition(position, width, height),
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            boxShadow: "0 8px 32px rgba(0,0,0,0.2)",
            padding: 12,
          }}
        >
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}
