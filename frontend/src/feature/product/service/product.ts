import { api } from "lib/api"
import type { ProductRecord, SkuCheck } from "feature/product/model/type"
import { productDetails } from "feature/product/model/form"

type Details = ReturnType<typeof productDetails>
export type Opening = { warehouse_id: string; bin_id: string | null; quantity: number }
type VariantRequest = Details & {
  parent_product_id?: string
  base_value?: string
  option: string
  warehouse_id: string
  bin_id: string | null
  client_ref: string
  variants: { value: string; sku: string; quantity: number; bin_id?: string }[]
}

export const productService = {
  generateSku: (name: string, variant = "") =>
    api<{ sku: string }>(
      `/product-sku/generate?name=${encodeURIComponent(name)}&variant=${encodeURIComponent(variant)}`,
    ),
  rememberLocation: (warehouse_id: string, bin_id: string) =>
    api("/location-preference", { method: "PUT", body: { warehouse_id, bin_id } }),
  checkSku: (sku: string, exclude?: string) =>
    api<SkuCheck>(
      `/product-sku?sku=${encodeURIComponent(sku)}${exclude ? `&exclude_product_id=${encodeURIComponent(exclude)}` : ""}`,
    ),
  archive: (id: string, body: { expected_sku: string; reason: string; confirm: true }) =>
    api(`/products/${id}/archive-for-replacement`, { method: "POST", body }),
  link: (
    id: string,
    body: {
      other_product_id: string
      option: string
      group_name: string
      product_value: string
      other_value: string
      confirm: true
    },
  ) => api(`/products/${id}/variant-link`, { method: "POST", body }),
  create: (
    body: Details & {
      sku: string
      client_ref: string
      opening_stock?: Opening
      opening_locations?: Opening[]
    },
  ) => api<ProductRecord>("/products", { method: "POST", body }),
  update: (
    id: string,
    body: Details & { sku?: string; expected_sku?: string; confirm_sku_change?: true },
  ) => api<{ ok: boolean; updated_at?: string }>(`/products/${id}`, { method: "PATCH", body }),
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
