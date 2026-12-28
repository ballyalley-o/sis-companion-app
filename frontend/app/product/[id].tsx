import { useLocalSearchParams } from "expo-router"
import { ProductDetail } from "feature/product/screen/product-detail"

export default function ProductPage() {
  const { id, wh } = useLocalSearchParams<{ id: string; wh?: string }>()
  return <ProductDetail id={id} wh={wh} />
}
