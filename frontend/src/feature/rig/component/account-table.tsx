import { View } from "react-native"
import { Body, Button, IconButton } from "component/ui"
import { RecordTable } from "feature/equipment/component/record-table"
import { useTheme } from "design/theme"
import { rigLabel } from "feature/rig/model/label"
import { rigClassificationLabel } from "feature/rig/model/classification"
import type { RigAccount } from "feature/rig/model/account-list"
import type { Sort } from "component/table/sort"

export function RigAccountTable({
  rigs,
  sort,
  onSort,
  onOpen,
  maxHeight,
}: {
  rigs: RigAccount[]
  sort: Sort
  onSort: (sort: Sort) => void
  onOpen: (rig: RigAccount) => void
  maxHeight: number
}) {
  const { colors } = useTheme()
  return (
    <RecordTable<RigAccount>
      label="Rig accounts"
      rows={rigs}
      rowKey={(rig) => rig.id}
      maxHeight={maxHeight}
      sort={sort}
      onSort={onSort}
      columns={[
        {
          label: "Rig",
          sortKey: "number",
          width: 120,
          render: (rig) => (
            <Button compact title={rigLabel(rig)} variant="ghost" onPress={() => onOpen(rig)} />
          ),
        },
        {
          label: "Nickname",
          sortKey: "nicknames",
          width: 230,
          render: (rig) =>
            rig.nicknames?.length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                {rig.nicknames.map((name) => (
                  <Body
                    key={name}
                    style={{
                      fontSize: 11,
                      lineHeight: 16,
                      paddingHorizontal: 5,
                      paddingVertical: 1,
                      borderRadius: 3,
                      backgroundColor: colors.surfaceTertiary,
                    }}
                  >
                    {name}
                  </Body>
                ))}
              </View>
            ) : (
              <Body style={{ fontSize: 12 }}>—</Body>
            ),
        },
        {
          label: "Classification",
          sortKey: "classification",
          width: 165,
          render: (rig) => (
            <Body style={{ fontSize: 13 }}>{rigClassificationLabel(rig.classification)}</Body>
          ),
        },
        {
          label: "Home state",
          sortKey: "warehouse_id",
          width: 120,
          render: (rig) => (
            <Body style={{ fontSize: 13 }}>{rig.warehouse_id || "Not configured"}</Body>
          ),
        },
        {
          label: "Base area",
          sortKey: "base_area",
          width: 240,
          render: (rig) => <Body style={{ fontSize: 13 }}>{rig.base_area || "Not recorded"}</Body>,
        },
        {
          label: "Action",
          width: 76,
          render: (rig) => (
            <IconButton compact icon="eye-outline" label="View account" onPress={() => onOpen(rig)} />
          ),
        },
      ]}
    />
  )
}
