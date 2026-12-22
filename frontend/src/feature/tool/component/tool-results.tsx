import { NicknameChip } from "feature/equipment/component/nickname-chip"
import { TotalOwned } from "feature/tool/component/total-owned"
import { memo } from "react"
import { View } from "react-native"
import { Body, Button, Card, Label, Row } from "component/ui"
import { RecordTable } from "feature/equipment/component/record-table"
import type { Sort } from "component/table/sort"
import type { Tool } from "feature/tool/model/inventory-list"

type Props = {
  items: Tool[]
  desktop: boolean
  staff: boolean
  unrestricted: boolean
  warehouse: string
  sort: Sort
  onSort: (sort: Sort) => void
  open: (mode: "add" | "count" | "edit", tool?: Tool) => void
}
export const ToolResults = memo(function ToolResults({
  items,
  desktop,
  staff,
  unrestricted,
  warehouse,
  sort,
  onSort,
  open,
}: Props) {
  const quantityCell = (
    item: Tool,
    key: "warehouse_quantity" | "all_rig_quantity" | "total_quantity",
  ) => (
    <Body style={{ fontSize: 13 }}>
      {item.quantity_recorded === false ? "—" : `${item[key]} ${item.unit}`}
    </Body>
  )
  const actions = (item: Tool) =>
    staff ? (
      <Row style={{ gap: 4, flexWrap: "wrap" }}>
        <Button
          title="Quantity"
          variant="secondary"
          compact
          style={{ minHeight: desktop ? 34 : 44, paddingVertical: 4, paddingHorizontal: 8 }}
          onPress={() => open("count", item)}
        />
        {(unrestricted || item.home_warehouse_id === warehouse) && (
          <Button
            title="Edit"
            variant="ghost"
            compact
            style={{ minHeight: desktop ? 34 : 44, paddingVertical: 4, paddingHorizontal: 8 }}
            onPress={() => open("edit", item)}
          />
        )}
      </Row>
    ) : null
  return (
    <>
      {desktop ? (
        <RecordTable<Tool>
          label="Tool inventory"
          rows={items}
          rowKey={(item) => item.tool_id}
          maxHeight={600}
          sort={sort}
          onSort={onSort}
          columns={[
            {
              label: "Tool",
              sortKey: "name",
              width: 300,
              render: (item) => (
                <View style={{ gap: 2 }}>
                  <Body style={{ fontSize: 13, fontWeight: "700" }}>{item.name}</Body>
                  <NicknameChip equipment={{nicknames: item.aliases}} compact />
                  <Body style={{ fontSize: 11 }}>
                    {item.category || (item.kind === "equipment" ? "Equipment type" : "Tool")}
                  </Body>
                  {item.quantity_recorded === false ? (
                    <Label>Quantity not recorded</Label>
                  ) : item.minimum_quantity > 0 &&
                    item.available_quantity <= item.minimum_quantity ? (
                    <Label>Low availability</Label>
                  ) : null}
                </View>
              ),
            },
            {
              label: "Code",
              sortKey: "code",
              width: 110,
              render: (item) => <Body style={{ fontSize: 12 }}>{item.code}</Body>,
            },
            {
              label: "Warehouse",
              sortKey: "warehouse_quantity",
              width: 110,
              render: (item) => quantityCell(item, "warehouse_quantity"),
            },
            {
              label: "With rigs",
              sortKey: "all_rig_quantity",
              width: 100,
              render: (item) => quantityCell(item, "all_rig_quantity"),
            },
            {
              label: "Total owned",
              sortKey: "total_quantity",
              width: 110,
              render: (item) => (
                <TotalOwned
                  id={item.tool_id}
                  name={item.name}
                  quantity={item.total_quantity}
                  unit={item.unit}
                  recorded={item.quantity_recorded !== false}
                  warehouse={warehouse}
                />
              ),
            },
            ...(staff ? [{ label: "Manage", width: 200, render: actions }] : []),
          ]}
        />
      ) : (
        items.map((item) => (
          <Card key={item.tool_id} style={{ padding: 12, gap: 6 }}>
            <Body style={{ fontSize: 15, fontWeight: "700" }}>{item.name}</Body>
                  <NicknameChip equipment={{nicknames: item.aliases}} compact />
            <Body style={{ fontSize: 12 }}>
              {item.code} · {item.category || "Tool"}
            </Body>
            <Body style={{ fontSize: 13 }}>
              {item.quantity_recorded === false
                ? "Quantity not recorded"
                : `Warehouse ${item.warehouse_quantity} · With rigs ${item.all_rig_quantity}`}
            </Body>
            <Row>
              <Label>Total owned</Label>
              <TotalOwned
                id={item.tool_id}
                name={item.name}
                quantity={item.total_quantity}
                unit={item.unit}
                recorded={item.quantity_recorded !== false}
                warehouse={warehouse}
              />
            </Row>
            {actions(item)}
          </Card>
        ))
      )}
    </>
  )
})
