import { api } from "lib/api"
import type { equipmentCreatePayload } from "feature/equipment/model/create"

export type DuplicatePreview = {
  source_id: string
  draft: Record<string, string>
  kit_items: import("feature/equipment/model/setup").KitContent[]
  nicknames: string[]
}
export const equipmentService = {
  duplicate: (id: string) =>
    api<DuplicatePreview>(`/equipment/${encodeURIComponent(id)}/duplicate-preview`, {
      method: "POST",
      body: {},
    }),
  create: (body: ReturnType<typeof equipmentCreatePayload>) =>
    api<{ id: string }>("/equipment", { method: "POST", body }),
}
