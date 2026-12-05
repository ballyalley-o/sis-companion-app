import { useApi } from "lib/hook"
import { useAuth } from "state/auth"

export type Feature = "zoho_purchase_orders" | "stocktake" | "rig_kits"
export type FeatureSetting = { revision: number; flags: Record<Feature, boolean> }
export const FEATURE_OPTION: { key: Feature; label: string; description: string }[] = [
  { key: "zoho_purchase_orders", label: "Zoho purchase orders", description: "Zoho order lookup, linking and receiving against purchase orders." },
  { key: "stocktake", label: "Stocktake & cycle counts", description: "Bin counts, variance review and stocktake completion." },
  { key: "rig_kits", label: "Rig kits", description: "Reusable stock kits and selecting a kit when requesting stock." },
]
export function useFeatures() {
  const { user } = useAuth()
  const query = useApi<FeatureSetting>(user ? "/feature-settings" : null)
  return { ...query, enabled: (feature: Feature) => query.data?.flags[feature] === true }
}
