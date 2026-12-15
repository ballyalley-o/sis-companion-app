import { ScrollView, View } from "react-native"
import { useLocalSearchParams } from "expo-router"
import { useApi, fmtDate } from "lib/hook"
import { Body, Card, ErrorState, H3, Header, Label, Loading } from "component/ui"
import { spacing, useTheme } from "design/theme"
export default function ReceiptDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const q = useApi<any>(`/receipts/${encodeURIComponent(id)}`)
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header title={q.data?.number || "Receipt"} subtitle="Stock received" />
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={q.error.message} onRetry={q.refetch} />
      ) : (
        q.data && (
          <ScrollView
            contentContainerStyle={{
              padding: spacing.lg,
              gap: spacing.md,
              maxWidth: 900,
              width: "100%",
              alignSelf: "center",
            }}
          >
            <Card>
              <H3>{q.data.supplier || "Goods received"}</H3>
              <Body>
                {q.data.warehouse_id} · Received{" "}
                {q.data.received_date || fmtDate(q.data.created_at)}
              </Body>
              <Body>Received by: {q.data.received_by}</Body>
              <Body>Reference: {q.data.reference || "Not supplied"}</Body>
              {!!q.data.notes && <Body>{q.data.notes}</Body>}
            </Card>
            {(q.data.items || []).map((item: any, index: number) => (
              <Card key={`${item.product_id}-${index}`}>
                <H3>{item.name}</H3>
                <Label>{item.sku}</Label>
                <Body>
                  {item.qty} {item.unit} · {item.bin_code}
                </Body>
              </Card>
            ))}
          </ScrollView>
        )
      )}
    </View>
  )
}
