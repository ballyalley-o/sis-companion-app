import { useEffect, useRef, useState, type ReactNode } from "react"
import {
  AccessibilityInfo,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Button, H3, Label, Row } from "component/ui"
import { spacing, useTheme } from "design/theme"
export function DetailDrawer({
  visible,
  onClose,
  title,
  subtitle,
  children,
  scroll = true,
  label = "Details",
}: {
  visible: boolean
  onClose: () => void
  title: string
  subtitle: string
  children: ReactNode
  scroll?: boolean
  label?: string
}) {
  const { colors } = useTheme()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const size = Math.min(width, 480)
  const [progress] = useState(() => new Animated.Value(0))
  const [mounted, setMounted] = useState(visible)
  const reduced = useRef(false)
  if (visible && !mounted) setMounted(true)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      reduced.current = value
    })
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      reduced.current = value
    })
    return () => subscription.remove()
  }, [])
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: reduced.current ? 0 : visible ? 300 : 200,
      useNativeDriver: Platform.OS !== "web",
    })
    animation.start(({ finished }) => {
      if (finished && !visible) setMounted(false)
    })
    return () => animation.stop()
  }, [visible, progress])
  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        <Animated.View
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: colors.overlay,
            opacity: progress,
          }}
        >
          <Pressable
            accessibilityLabel="Close item details"
            onPress={onClose}
            style={{ flex: 1 }}
          />
        </Animated.View>
        <Animated.View
          testID="count-item-drawer"
          accessibilityViewIsModal
          style={{
            width: size,
            flex: 1,
            backgroundColor: colors.surfaceSecondary,
            borderLeftWidth: 1,
            borderColor: colors.border,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            transform: [
              { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [size, 0] }) },
            ],
          }}
        >
          <View
            style={{
              padding: spacing.lg,
              borderBottomWidth: 1,
              borderColor: colors.border,
              gap: spacing.sm,
            }}
          >
            <Row>
              <Label style={{ flex: 1 }}>{label}</Label>
              <Button title="Close" variant="ghost" onPress={onClose} />
            </Row>
            <H3>{title}</H3>
            <Label>{subtitle}</Label>
          </View>
          {scroll ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={{ flex: 1 }}>{children}</View>
          )}
        </Animated.View>
      </View>
    </Modal>
  )
}
