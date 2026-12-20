import { useSyncExternalStore } from "react"
import { Pressable, Text, View } from "react-native"
import { useAuth } from "state/auth"
import { useTheme } from "design/theme"
import { reasonOptions, reasonSnapshot, subscribeReason } from "lib/reason-suggestion"

export function ReasonSuggestion({
  value,
  onChange,
}: {
  value?: string
  onChange: (value: string) => void
}) {
  const { user } = useAuth()
  const { colors } = useTheme()
  const history = useSyncExternalStore(subscribeReason, reasonSnapshot, reasonSnapshot)
  if (user?.role !== "admin") return null
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {reasonOptions(history).map((text) => (
        <Pressable
          key={text}
          accessibilityRole="button"
          accessibilityLabel={`Use reason: ${text}`}
          accessibilityState={{ selected: value === text }}
          onPress={() => onChange(text)}
          hitSlop={6}
          style={{
            paddingVertical: 5,
            paddingHorizontal: 8,
            minHeight: 28,
            maxWidth: "100%",
            borderRadius: 3,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: value === text ? colors.surfaceTertiary : colors.surfaceSecondary,
          }}
        >
          <Text numberOfLines={1} style={{ fontSize: 11, color: colors.onSurface }}>
            {text}
          </Text>
        </Pressable>
      ))}
    </View>
  )
}
