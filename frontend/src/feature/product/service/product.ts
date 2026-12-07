import { api } from "lib/api"
import type { ProductRecord } from "feature/product/model/type"
import { productDetails } from "feature/product/model/form"

type Details = ReturnType<typeof productDetails>
export type Opening = { warehouse_id: string; bin_id: string | null; quantity: number }
type VariantRequest = Details & {
  option: string
  warehouse_id: string
  bin_id: string | null
  client_ref: string
  variants: { value: string; sku: string; quantity: number }[]
}

export const productService = {
  create: (
    body: Details & {
      sku: string
      client_ref: string
      opening_stock?: Opening
      opening_locations?: Opening[]
    },
  ) => api<ProductRecord>("/products", { method: "POST", body }),
  update: (id: string, body: Details) =>
    api<{ ok: boolean }>(`/products/${id}`, { method: "PATCH", body }),
  createVariant: (body: VariantRequest) => api("/product-variant", { method: "POST", body }),
  correctStock: (id: string, body: Opening & { expected_quantity: number; reason: string }) =>
    api(`/products/${id}/stock`, { method: "PUT", body }),
  removeLocation: (
    id: string,
    body: {
      warehouse_id: string
      bin_id: string
      expected_quantity: number
      reason: string
      client_ref: string
    },
  ) => api(`/products/${id}/stock`, { method: "DELETE", body }),
  setupLocation: (warehouse: string, revision: number) =>
    api(`/warehouse-layout/${warehouse}/setup`, {
      method: "POST",
      body: {
        expected_revision: revision,
        sec4_revision: warehouse === "QLD",
        include_outdoor: warehouse === "QLD",
        include_storeroom: true,
      },
    }),
}
