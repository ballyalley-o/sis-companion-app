import { useState } from "react"
import { Pressable, ScrollView, View } from "react-native"
import { Body, Button, ErrorState, Field, Icon, Label, Loading, Row } from "component/ui"
import { spacing, useTheme } from "design/theme"
import { suggestBin } from "lib/tool/bin-search"
export type BinOption = {
  id: string
  code: string
  name?: string
  nicknames?: string[]
  section_aliases?: string[]
  aliases?: string[]
  location_name?: string
  description?: string
  active?: boolean
}
export function BinSelector({
  bins,
  selected,
  onChange,
  multiple = false,
  loading,
  error,
  onRetry,
  testID = "bin-selector",
}: {
  bins: BinOption[]
  selected: string[]
  onChange: (ids: string[]) => void
  multiple?: boolean
  loading?: boolean
  error?: Error | null
  onRetry?: () => unknown
  testID?: string
}) {
  const { colors } = useTheme()
  const [search, setSearch] = useState("")
  const matches = suggestBin(bins, search)
  return (
    <View style={{ gap: spacing.sm }} testID={testID}>
      <Field
        testID={`${testID}-search`}
        label="Find location"
        placeholder="Bin, yard, container or storeroom"
        value={search}
        onChangeText={setSearch}
      />
      <Label>
        {selected.length} selected · {matches.length} matching locations
      </Label>
      {multiple && (
        <Row style={{ flexWrap: "wrap" }}>
          <Button
            title="Select matching bins"
            variant="ghost"
            disabled={!matches.length}
            onPress={() => onChange([...new Set([...selected, ...matches.map((bin) => bin.id)])])}
          />
          <Button
            title="Clear selection"
            variant="ghost"
            disabled={!selected.length}
            onPress={() => onChange([])}
          />
        </Row>
      )}
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error.message} onRetry={onRetry || (() => {})} />
      ) : (
        <ScrollView
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          style={{ maxHeight: 240 }}
          contentContainerStyle={{ gap: spacing.xs }}
        >
          {matches.slice(0, 100).map((bin) => (
            <Pressable
              key={bin.id}
              testID={`${testID}-${bin.id}`}
              accessibilityRole={multiple ? "checkbox" : "radio"}
              accessibilityLabel={bin.code}
              accessibilityState={{ checked: selected.includes(bin.id) }}
              onPress={() =>
                onChange(
                  multiple
                    ? selected.includes(bin.id)
                      ? selected.filter((id) => id !== bin.id)
                      : [...selected, bin.id]
                    : [bin.id],
                )
              }
              style={{
                padding: spacing.md,
                minHeight: 52,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: selected.includes(bin.id)
                  ? colors.surfaceTertiary
                  : colors.surface,
                flexDirection: "row",
                gap: spacing.sm,
                alignItems: "center",
              }}
            >
              <Icon
                name={selected.includes(bin.id) ? "checkbox-marked" : "checkbox-blank-outline"}
                size={22}
                color={colors.onSurface}
              />
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: "700" }}>{bin.code}</Body>
                <Label>
                  {bin.name || bin.location_name || bin.description || "Storage location"}
                </Label>
              </View>
            </Pressable>
          ))}
          {!matches.length && <Body>No matching active locations.</Body>}
          {matches.length > 100 && (
            <Body>Showing 100 locations. Refine your search to find another bin.</Body>
          )}
        </ScrollView>
      )}
    </View>
  )
}
