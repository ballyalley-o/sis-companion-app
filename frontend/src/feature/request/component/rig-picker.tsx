import { useState } from "react"
import { Pressable, ScrollView, View } from "react-native"
import { Body, Field, Icon } from "component/ui"
import { spacing, useTheme } from "design/theme"

export type RequestRig = { id: string; number: string; warehouse_id?: string }
export function RigPicker({
  rigs,
  value,
  onChange,
}: {
  rigs: RequestRig[]
  value: string
  onChange: (id: string) => void
}) {
  const { colors } = useTheme()
  const [search, setSearch] = useState("")
  const matches = rigs.filter((rig) =>
    rig.number.toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <View style={{ gap: spacing.sm }}>
      <Field
        testID="request-rig-search"
        label="Find rig"
        placeholder="Search rig number"
        value={search}
        onChangeText={setSearch}
      />
      <ScrollView
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: 240 }}
        contentContainerStyle={{ gap: spacing.xs }}
      >
        {matches.map((rig) => (
          <Pressable
            key={rig.id}
            testID={`request-rig-${rig.id}`}
            accessibilityRole="radio"
            accessibilityLabel={rig.number}
            accessibilityState={{ checked: value === rig.id }}
            onPress={() => onChange(rig.id)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.sm,
              padding: spacing.md,
              minHeight: 48,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: value === rig.id ? colors.surfaceTertiary : colors.surface,
            }}
          >
            <Icon
              name={value === rig.id ? "radiobox-marked" : "radiobox-blank"}
              size={22}
              color={colors.onSurface}
            />
            <Body>{rig.number}</Body>
          </Pressable>
        ))}
      </ScrollView>
      {!matches.length && (
        <Body>
          {rigs.length
            ? "No rigs match your search."
            : "No rigs configured for this warehouse. Ask an administrator to add a rig in Rig accounts, then refresh assignments."}
        </Body>
      )}
    </View>
  )
}
