import { useLocalSearchParams } from "expo-router"
import { StockEditScreen } from "feature/product/screen/stock-edit"

export default function StockEdit() {
  const params = useLocalSearchParams<{ id?: string; wh?: string; variant?: string }>()
  return (
    <StockEditScreen
      key={`${params.id || "new"}:${params.wh || ""}:${params.variant || ""}`}
      addVariant={params.variant === "1"}
      id={params.id}
      wh={params.wh}
    />
  )
}
