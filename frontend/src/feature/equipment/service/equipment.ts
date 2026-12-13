import { api } from "lib/api"
import type { equipmentCreatePayload } from "feature/equipment/model/create"

export const equipmentService = {
  create: (body: ReturnType<typeof equipmentCreatePayload>) =>
    api<{ id: string }>("/equipment", { method: "POST", body }),
}
