import { SortHeader } from "component/table/sort-header"
import type { Sort } from "component/table/sort"
import { Pressable, View } from "react-native"
import { Body, Label, Row, StatusPill } from "component/ui"
import { Order, orderStatus } from "lib/type/order"
import { orderTitle } from "feature/order/model/order-list"
import { spacing, useTheme } from "design/theme"

export function OrderTable({
  orders,
  onOpen,
  onChangeStatus,
  sort,
  onSort,
}: {
  sort?: Sort
  onSort?: (value: Sort) => void
  orders: Order[]
  onOpen: (order: Order) => void
  onChangeStatus?: (order: Order) => void
}) {
  const { colors } = useTheme()
  return (
    <View>
      <Row style={{ padding: spacing.md, backgroundColor: colors.surfaceTertiary }}>
        <Label style={{ flex: 2 }}>Order number</Label>
        <Label style={{ flex: 2 }}>Customer / rig</Label>
        <Label style={{ flex: 1 }}>Status</Label>
      </Row>
      {orders.map((order) => (
        <Pressable
          key={order.id}
          accessibilityRole="button"
          accessibilityLabel={orderTitle(order)}
          onPress={() => onOpen(order)}
          style={{ padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border }}
        >
          <Row>
            <View style={{ flex: 2 }}>
              <Body style={{ fontWeight: "800" }}>{orderTitle(order)}</Body>
              <Label>Manifest {order.manifest_id || "pending"}</Label>
            </View>
            <Body style={{ flex: 2 }}>
              {order.customer_name} {order.rig_number}
            </Body>
            <View style={{ flex: 1 }}>
              <Pressable
                testID={`order-status-${order.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Change status for ${orderTitle(order)}`}
                onPress={(event) => {
                  event.stopPropagation()
                  ;(onChangeStatus || onOpen)(order)
                }}
              >
                <StatusPill status={order.status} label={orderStatus(order)} />
                <Label>Change ▾</Label>
              </Pressable>
            </View>
          </Row>
        </Pressable>
      ))}
    </View>
  )
}
