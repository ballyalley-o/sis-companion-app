import { View } from "react-native"
import { Body, ChipRow, Label } from "component/ui"
import { spacing } from "design/theme"
export function ProfileOption({
  registration,
  service,
  onRegistration,
  onService,
}: {
  registration: boolean
  service: boolean
  onRegistration: (value: boolean) => void
  onService: (value: boolean) => void
}) {
  return (
    <View style={{ gap: spacing.sm }}>
      <Label>Applicable records</Label>
      <Body>
        A contents-only kit can leave both off. Enable these records only when the asset needs them.
      </Body>
      <Label>Vehicle / plant registration</Label>
      <ChipRow
        testIDPrefix="equipment-registration"
        value={registration ? "yes" : "no"}
        onChange={(value) => onRegistration(value === "yes")}
        options={[
          { value: "no", label: "Not required" },
          { value: "yes", label: "Track registration" },
        ]}
      />
      <Label>Servicing</Label>
      <ChipRow
        testIDPrefix="equipment-service"
        value={service ? "yes" : "no"}
        onChange={(value) => onService(value === "yes")}
        options={[
          { value: "no", label: "Not required" },
          { value: "yes", label: "Track service" },
        ]}
      />
    </View>
  )
}
