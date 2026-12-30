import { CatalogueManager } from "component/catalogue-choice"
import { useState } from "react"
import { View } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import {
  Body,
  Button,
  Card,
  ErrorState,
  Field,
  H3,
  Label,
  Loading,
  Row,
  useToast,
} from "component/ui"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { spacing, useTheme } from "design/theme"

const CHOICE = [
  { value: "type", label: "Equipment type" },
  { value: "status", label: "Loan availability" },
  { value: "asset_status", label: "Equipment status" },
  { value: "maintenance", label: "Maintenance status" },
] as const

type Kind = (typeof CHOICE)[number]["value"]
export function EquipmentChoice() {
  const { colors } = useTheme()
  const options = useApi<Record<Kind, string[]>>("/equipment-option")
  const query = useQueryClient()
  const toast = useToast()
  const [kind, setKind] = useState<Kind>("type")
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const add = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      await api(`/equipment-option/${kind}`, { method: "POST", body: { name: name.trim() } })
      await query.invalidateQueries({ queryKey: ["/equipment-option"] })
      await query.invalidateQueries({ queryKey: ["/catalogue-choice/type"] })
      setName("")
      toast("Equipment choice added")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add choice", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card testID="admin-equipment-choice" style={{ gap: spacing.md, flexShrink: 0 }}>
      <H3>Equipment choices</H3>
      <Body>Manage the shared choices available when adding or editing equipment.</Body>
      <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
        {CHOICE.map((item) => (
          <Button
            key={item.value}
            title={item.label}
            testID={`equipment-choice-${item.value}`}
            disabled={busy}
            variant={kind === item.value ? "primary" : "secondary"}
            onPress={() => {
              setKind(item.value)
              setName("")
            }}
          />
        ))}
      </Row>
      {options.isLoading ? (
        <Loading />
      ) : options.isError ? (
        <ErrorState message={options.error.message} onRetry={options.refetch} />
      ) : (
        <View style={{ gap: spacing.sm }}>
          <Label>Current choices</Label>
          <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
            {(options.data?.[kind] || []).map((value) => (
              <Body
                key={value}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  backgroundColor: colors.surfaceTertiary,
                  flexShrink: 1,
                }}
              >
                {value}
              </Body>
            ))}
          </Row>
          <Field
            testID="equipment-choice-name"
            label="New choice"
            value={name}
            onChangeText={setName}
            maxLength={80}
            editable={!busy}
          />
          <Button
            testID="equipment-choice-add"
            title="Add choice"
            onPress={add}
            loading={busy}
            disabled={!name.trim()}
          />
        </View>
      )}
      <Body>
        Only Active equipment with Available loan status can be loaned. Signed out and Overdue are
        automatic.
      </Body>
      <CatalogueManager />
    </Card>
  )
}
