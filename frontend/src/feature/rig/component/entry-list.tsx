import { Pressable, View, ScrollView } from "react-native"
import { Body, H3, Icon, Label, Row } from "component/ui"
import { useTheme } from "design/theme"
import { entryTotals, type RigEntry, type BatchResult } from "feature/rig/model/entry"
export function RigEntryList({
  entries,
  result,
  locked,
  onEdit,
  onRemove,
}: {
  entries: RigEntry[]
  result: BatchResult | null
  locked: boolean
  onEdit: (index: number) => void
  onRemove: (index: number) => void
}) {
  const { colors } = useTheme()
  return (
    <View testID="rig-entry-list" style={{ gap: 6 }}>
      <H3>Selected items · {entries.length}</H3>
      <ScrollView
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: locked ? 380 : 220 }}
      >
        {entries.map((entry, index) => {
          const outcome = result?.items.find((row) => row.index === index)
          return (
            <View
              key={index}
              testID={`rig-entry-${index}`}
              style={{
                paddingVertical: 8,
                borderBottomWidth: 1,
                borderColor: colors.border,
                gap: 4,
              }}
            >
              <Row style={{ gap: 6 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Body style={{ fontWeight: "700" }}>
                    {index + 1}. {entry.name}
                  </Body>
                  <Label>
                    {entry.kind === "pickup"
                      ? entry.bin_code
                      : [entry.category, entry.identifier].filter(Boolean).join(" · ")}
                  </Label>
                </View>
                <Body>
                  {entry.quantity} {entry.unit}
                </Body>
                {!locked &&
                  (
                    [
                      ["pencil-outline", "Edit", onEdit],
                      ["close", "Remove", onRemove],
                    ] as const
                  ).map(([icon, label, action]) => (
                    <Pressable
                      key={label}
                      testID={`rig-entry-${label.toLowerCase()}-${index}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${label} ${entry.name}`}
                      style={{
                        width: 44,
                        height: 44,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                      onPress={() => action(index)}
                    >
                      <Icon name={icon} size={20} color={colors.onSurface} />
                    </Pressable>
                  ))}
              </Row>
              {entry.kind === "tool" && !!entry.details && (
                <Body numberOfLines={2}>{entry.details}</Body>
              )}
              {entry.kind === "tool" &&
                entry.detail_fields.map((field, i) => (
                  <Body key={i} style={{ fontSize: 13 }}>
                    {field.label}: {field.value}
                  </Body>
                ))}
              {!!entry.note && <Body style={{ fontSize: 12 }}>{entry.note}</Body>}
              {outcome && (
                <Body style={{ color: outcome.status === "saved" ? colors.success : colors.error }}>
                  {outcome.status === "saved" ? "Saved" : outcome.error || "Not saved — retry"}
                </Body>
              )}
            </View>
          )
        })}
      </ScrollView>
      {!!entries.length && <Label>{entryTotals(entries)}</Label>}
    </View>
  )
}
