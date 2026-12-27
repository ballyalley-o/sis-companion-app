import { useRef, type ComponentRef } from "react"
import { Platform, Pressable, ScrollView, Text, View } from "react-native"
import { fonts, radius, useDensity, useTheme } from "design/theme"

type Option<T> = { label: string; value: T; badge?: number }
export function TabStrip<T extends string>({
  options,
  value,
  onChange,
  testIDPrefix,
}: {
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
  testIDPrefix: string
}) {
  const { colors } = useTheme()
  const d = useDensity()
  const tabs = useRef<Record<string, ComponentRef<typeof View> | null>>({})
  return (
    <View
      style={{
        backgroundColor: colors.surfaceTertiary,
        borderColor: colors.border,
      }}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ paddingHorizontal: 4, paddingTop: 3, alignItems: "stretch" }}
      >
        <View accessibilityRole="tablist" style={{ flexDirection: "row" }}>
          {options.map((option, index) => {
            const selected = option.value === value
            return (
              <Pressable
                key={option.value}
                ref={(node) => {
                  tabs.current[option.value] = node
                }}
                testID={`${testIDPrefix}-${option.value}`}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                aria-selected={selected}
                onPress={() => onChange(option.value)}
                {...(Platform.OS === "web"
                  ? {
                      tabIndex: selected ? 0 : -1,
                      onKeyDown: (event: any) => {
                        const next =
                          event.key === "Home"
                            ? 0
                            : event.key === "End"
                              ? options.length - 1
                              : event.key === "ArrowRight"
                                ? (index + 1) % options.length
                                : event.key === "ArrowLeft"
                                  ? (index + options.length - 1) % options.length
                                  : -1
                        if (next < 0) return
                        event.preventDefault()
                        onChange(options[next].value)
                        const target = tabs.current[options[next].value]
                        target?.focus()
                      },
                    }
                  : {})}
                style={({ hovered, pressed }) => ({
                  minHeight: d.tab,
                  paddingHorizontal: d.inset,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  borderTopLeftRadius: radius.md,
                  borderTopRightRadius: radius.md,
                  borderWidth: 1,
                  borderColor: selected ? colors.border : "transparent",
                  borderBottomWidth: 0,
                  marginBottom: 0,
                  backgroundColor: selected
                    ? colors.surface
                    : hovered || pressed
                      ? colors.surfaceSecondary
                      : "transparent",
                })}
              >
                {index > 0 && !selected && options[index - 1].value !== value && (
                  <View
                    style={{
                      position: "absolute",
                      left: -1,
                      top: 12,
                      bottom: 12,
                      width: 1,
                      backgroundColor: colors.border,
                    }}
                  />
                )}
                <Text
                  style={{
                    fontFamily: fonts.text,
                    fontSize: d.body,
                    color: selected ? colors.onSurface : colors.muted,
                    fontWeight: selected ? "700" : "500",
                  }}
                >
                  {option.label}
                </Text>
                {!!option.badge && (
                  <View
                    style={{
                      backgroundColor: colors.info,
                      borderRadius: 10,
                      paddingHorizontal: 6,
                      minWidth: 20,
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ color: colors.onInfo, fontSize: 12 }}>{option.badge}</Text>
                  </View>
                )}
              </Pressable>
            )
          })}
        </View>
      </ScrollView>
    </View>
  )
}
