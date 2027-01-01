import { useApi } from "lib/hook"
import { useAuth } from "state/auth"

export type Feature = "add_product" | "add_tool" | "add_equipment" | "new_order" | "email_verification" | "zoho_purchase_orders" | "stocktake" | "rig_kits"
export type FeatureSetting = { revision: number; flags: Record<Feature, boolean> }
export const FEATURE_OPTION: { key: Feature; label: string; description: string }[] = [
  { key: "email_verification", label: "Account · Verify new email addresses", description: "New users enter a code at first password sign-in. Requires a configured email sender." },
  { key: "add_product", label: "Stock · Add product", description: "Create products through the stock form." },
  { key: "add_tool", label: "Tool · Add tool", description: "Create catalogue tools through the tool form." },
  { key: "add_equipment", label: "Equipment · Add equipment", description: "Register individual assets through the equipment form." },
  { key: "new_order", label: "Order · New order", description: "Create orders and drafts. Existing orders remain editable." },
  { key: "zoho_purchase_orders", label: "Zoho purchase orders", description: "Zoho order lookup, linking and receiving against purchase orders." },
  { key: "stocktake", label: "Stocktake & cycle counts", description: "Bin counts, variance review and stocktake completion." },
  { key: "rig_kits", label: "Rig kits", description: "Reusable stock kits and selecting a kit when requesting stock." },
]
export function useFeatures() {
  const { user } = useAuth()
  const query = useApi<FeatureSetting>(user ? "/feature-settings" : null)
  return { ...query, enabled: (feature: Feature) => query.data?.flags[feature] ?? ["add_product", "add_tool", "add_equipment", "new_order"].includes(feature) }
}
