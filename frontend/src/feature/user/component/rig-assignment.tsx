import { View } from "react-native"
import { Body, Button, Chip, ErrorState, Label, Loading, Row } from "component/ui"
import { spacing } from "design/theme"

export type AssignmentRig = { id: string; number: string; warehouse_id?: string }
export function RigAssignment({
  rigs,
  warehouse,
  selected,
  multiple,
  loading,
  error,
  onRetry,
  onChange,
}: {
  rigs: AssignmentRig[]
  warehouse: string
  selected: string[]
  multiple: boolean
  loading: boolean
  error?: Error | null
  onRetry: () => unknown
  onChange: (ids: string[]) => void
}) {
  const available = rigs.filter((rig) => rig.warehouse_id === warehouse)
  return (
    <View style={{ gap: spacing.sm }} testID="rig-assignment">
      <Label>{multiple ? "Assigned rigs" : "Assigned rig"}</Label>
      <Body>
        {multiple
          ? "Select the rigs this person works with."
          : "Choose a rig for this driller, or leave unassigned."}
      </Body>
      {loading ? (
        <Loading text="Loading rigs…" />
      ) : error ? (
        <ErrorState message={error.message} onRetry={onRetry} />
      ) : (
        <>
          <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
            <Chip
              testID="rig-unassigned"
              label="Unassigned"
              selected={!selected.length}
              onPress={() => onChange([])}
            />
            {available.map((rig) => (
              <Chip
                key={rig.id}
                testID={`rig-choice-${rig.id}`}
                label={rig.number}
                selected={selected.includes(rig.id)}
                onPress={() =>
                  onChange(
                    selected.includes(rig.id)
                      ? selected.filter((id) => id !== rig.id)
                      : multiple
                        ? [...selected, rig.id]
                        : [rig.id],
                  )
                }
              />
            ))}
          </Row>
          {!available.length && (
            <Body>
              No rigs are configured for {warehouse}. Add a rig in Rig accounts, then refresh here.
            </Body>
          )}
          <Button title="Refresh rigs" variant="ghost" onPress={onRetry} />
        </>
      )}
    </View>
  )
}
