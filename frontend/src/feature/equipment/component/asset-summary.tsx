import { CurrentOwner } from "feature/equipment/component/current-owner"
import { NicknameChip } from "feature/equipment/component/nickname-chip"
import { equipmentProfile } from "feature/equipment/model/setup"
import { MaintenanceStatus } from "feature/equipment/component/maintenance-status"
import { View } from "react-native"
import { Image } from "expo-image"
import { Body, Card, H2, H3, Label, Row, StatusPill } from "component/ui"
import { spacing, useTheme } from "design/theme"

type Asset = {
  allocation_label?: string
  allocation?: { label?: string; kind?: string; tenure?: string }
  code: string
  name: string
  nicknames?: string[]
  nickname?: string
  category?: string
  warehouse_id: string
  legion_id?: string
  identifier?: string
  serial_number?: string
  make_model?: string
  make?: string
  model?: string
  created_by?: string
  storage_location?: string
  registration_number?: string
  registration_expiry?: string
  registration_expiry_note?: string
  maintenance_status?: string
  next_service_date?: string
  track_registration?: boolean
  track_service?: boolean
  serial_source?: string
  last_serviced?: string
  service_overdue?: boolean
  registration_expired?: boolean
  kit_missing_total?: number
  kit_incomplete?: boolean
  asset_status?: string
  overdue?: boolean
  status: string
  csv_attachment_count?: number
}

export function AssetSummary({
  asset: e,
  desktop,
  status,
  qr,
}: {
  asset: Asset
  desktop: boolean
  status: string
  qr?: string
}) {
  const { colors } = useTheme()
  const profile = equipmentProfile(e)
  const groups = [
    {
      title: "Asset identification",
      values: [
        ["Legion ID", e.legion_id],
        ["Identifier", e.identifier],

        ["Make / model", e.make_model || [e.make, e.model].filter(Boolean).join(" / ")],
      ],
    },
    {
      title: "Maintenance & registration",
      values: [
        ...(profile.service
          ? [
              ["Maintenance", e.maintenance_status],
              ["Last serviced", e.last_serviced],
              ["Next service", e.next_service_date],
            ]
          : []),
        ...(profile.registration
          ? [
              ["Registration", e.registration_number],
              ["Rego expiry", e.registration_expiry || e.registration_expiry_note],
            ]
          : []),
      ],
    },
    {
      title: "Home & record",
      values: [
        ["Home base", e.warehouse_id],
        ["Storage location", e.storage_location || "Not assigned"],
        ["Created by", e.created_by],
      ],
    },
  ].filter((group) => group.values.length)
  return (
    <View style={{ gap: spacing.md }} testID="equipment-summary">
      <Row style={{ alignItems: "flex-start", gap: spacing.md }}>
        <View style={{ flex: 1, minWidth: 0, gap: spacing.sm }}>
          <Label>
            {e.code} · {e.category || "Equipment"}
          </Label>
          <H2>{e.name}</H2>
          <CurrentOwner asset={e} />
          <NicknameChip equipment={e} />
          <View testID="equipment-serial-summary" style={{ paddingVertical: spacing.sm, gap: 4 }}>
            <Label>
              {e.serial_source === "internal" ? "Internal serial reference" : "Serial no."}
            </Label>
            <Body style={{ fontWeight: "700", color: colors.onSurface }}>
              {e.serial_number || "Not recorded"}
            </Body>
          </View>
          <Row style={{ flexWrap: "wrap", gap: spacing.sm }}>
            <StatusPill
              testID="equipment-detail-status"
              status={status === "Attached" ? "on_hold" : e.overdue ? "overdue" : e.status}
              label={status}
            />
            <StatusPill
              status={(e.asset_status || "Active") === "Active" ? "available" : "cancelled"}
              label={e.asset_status || "Active"}
            />
            {status === "Attached" && e.overdue && <StatusPill status="overdue" label="Overdue" />}
            {e.kit_incomplete && <StatusPill status="maintenance" label="Incomplete kit" />}
            {e.registration_expired && <StatusPill status="overdue" label="Rego expired" />}
          </Row>
        </View>
        {qr && (
          <View style={{ padding: 6, backgroundColor: "#FFFFFF" }}>
            <Image
              source={{ uri: qr }}
              accessibilityLabel="Equipment QR code"
              style={{ width: desktop ? 100 : 72, height: desktop ? 100 : 72 }}
              contentFit="contain"
            />
          </View>
        )}
      </Row>
      <View
        style={{
          flexDirection: desktop ? "row" : "column",
          alignItems: "stretch",
          gap: spacing.md,
        }}
      >
        {groups.map((group) => (
          <Card
            key={group.title}
            style={{
              flex: desktop ? 1 : undefined,
              minWidth: 0,
              padding: spacing.md,
              gap: spacing.md,
            }}
          >
            <H3>{group.title}</H3>
            {group.values.map(([label, value]) => (
              <View key={label} style={{ gap: 3 }}>
                <Label>{label}</Label>
                {label === "Maintenance" ? (
                  <MaintenanceStatus status={e.maintenance_status} overdue={e.service_overdue} />
                ) : (
                  <Body style={{ color: value ? colors.onSurface : colors.muted }}>
                    {value || "Not recorded"}
                  </Body>
                )}
              </View>
            ))}
          </Card>
        ))}
      </View>
      {!!e.csv_attachment_count && (
        <Body style={{ fontSize: 12 }}>
          {e.csv_attachment_count} attachments reported in the original CSV. Reference photos below
          show files uploaded to the app.
        </Body>
      )}
    </View>
  )
}
