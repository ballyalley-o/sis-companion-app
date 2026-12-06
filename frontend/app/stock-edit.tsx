import { useLocalSearchParams } from "expo-router"
import { StockEditScreen } from "feature/product/screen/stock-edit"

export default function StockEdit() {
  const params = useLocalSearchParams<{ id?: string; wh?: string }>()
  return (
    <StockEditScreen
      key={`${params.id || "new"}:${params.wh || ""}`}
      id={params.id}
      wh={params.wh}
    />
  )
}
