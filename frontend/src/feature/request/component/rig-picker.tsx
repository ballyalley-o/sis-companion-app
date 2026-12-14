import { useState } from "react"
import { Pressable, ScrollView, View } from "react-native"
import { Body, Button, Field, Icon } from "component/ui"
import { spacing, useTheme } from "design/theme"

export type RequestRig = {
  id: string
  number: string
  warehouse_id?: string
  nicknames?: string[]
  legion_id?: string
}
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
  const [expanded, setExpanded] = useState(!value)
  const selected = rigs.find((rig) => rig.id === value)
  const matches = rigs.filter((rig) =>
    [rig.number, rig.legion_id, ...(rig.nicknames || [])]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  )
  if (selected && !expanded)
    return (
      <View style={{ gap: spacing.sm }} testID="request-rig-selection">
        <Body>
          {selected.legion_id || selected.number}
          {selected.nicknames?.length ? ` · ${selected.nicknames.join(" · ")}` : ""}
        </Body>
        <Button title="Change rig" variant="secondary" onPress={() => setExpanded(true)} />
      </View>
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
            onPress={() => {
              onChange(rig.id)
              setExpanded(false)
              setSearch("")
            }}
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
            <Body style={{ flex: 1, minWidth: 0 }}>
              {rig.number}
              {rig.nicknames?.length ? ` · ${rig.nicknames.join(" · ")}` : ""}
            </Body>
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
