import { useEffect, useState } from "react"
import { Pressable, View } from "react-native"
import { Body, Button, ErrorState, Field, Label, Loading } from "component/ui"
import { useApi } from "lib/hook"
import { suggestBin } from "lib/tool/bin-search"
import { spacing, useTheme } from "design/theme"

type Location = {
  id: string
  code: string
  name?: string
  aliases?: string[]
  nicknames?: string[]
  active?: boolean
}
export function EquipmentLocation({
  warehouse,
  binId,
  text,
  onChange,
  onPendingChange,
}: {
  warehouse: string
  binId: string
  text: string
  onPendingChange?: (pending: boolean) => void
  onChange: (binId: string, text: string) => void
}) {
  const { colors } = useTheme()
  const bins = useApi<Location[]>(`/bins?warehouse_id=${encodeURIComponent(warehouse)}`)
  const [search, setSearch] = useState(text)
  const [open, setOpen] = useState(false)
  const selected = bins.data?.find((bin) => bin.id === binId)
  useEffect(() => {
    setSearch(binId ? selected?.code || "" : text)
  }, [binId, selected?.code, text])
  useEffect(() => {
    setOpen(false)
    onPendingChange?.(false)
    return () => onPendingChange?.(false)
  }, [warehouse, onPendingChange])
  const matches = search.trim() && open ? suggestBin(bins.data || [], search).slice(0, 5) : []
  return (
    <View style={{ gap: spacing.sm }}>
      <Field
        testID="equipment-location-input"
        label="Storage location"
        placeholder="Search a bin, yard, container or storeroom"
        value={search}
        maxLength={200}
        onFocus={() => setOpen(true)}
        onChangeText={(value) => {
          setSearch(value)
          setOpen(true)
          onChange("", value)
          onPendingChange?.(Boolean(value.trim()))
        }}
      />
      {open && search.trim() && (
        <View
          testID="equipment-location-suggestions"
          style={{
            borderWidth: 1,
            borderColor: colors.border,
            padding: spacing.sm,
            gap: spacing.sm,
          }}
        >
          <Label>Closest locations in {warehouse}</Label>
          {bins.isLoading ? (
            <Loading />
          ) : bins.isError ? (
            <ErrorState message={bins.error.message} onRetry={bins.refetch} />
          ) : (
            <>
              {matches.map((bin) => (
                <Pressable
                  key={bin.id}
                  testID={`equipment-location-${bin.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${bin.code}`}
                  onPress={() => {
                    onPendingChange?.(false)
                    onChange(bin.id, "")
                    setSearch(bin.code)
                    setOpen(false)
                  }}
                  style={{ padding: spacing.sm, minHeight: 44 }}
                >
                  <Body style={{ fontWeight: "700" }}>{bin.code}</Body>
                  {!!bin.name && <Body>{bin.name}</Body>}
                </Pressable>
              ))}
              {!matches.length && <Body>No matching saved location.</Body>}
              <Button
                title={`Use “${search.trim()}” as a location note`}
                variant="ghost"
                onPress={() => {
                  onPendingChange?.(false)
                  onChange("", search.trim())
                  setOpen(false)
                }}
              />
            </>
          )}
        </View>
      )}
      {!!binId && <Body>Saved location selected. Clear the field to remove it.</Body>}
    </View>
  )
}
