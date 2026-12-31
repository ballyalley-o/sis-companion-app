import { rigLabel, rigOptionLabel } from "./label"
import { rigClassificationLabel } from "./classification"
import { sortRows, Sort } from "component/table/sort"

export type RigAccount = {
  id: string
  number: string
  nicknames?: string[]
  legion_id?: string
  warehouse_id?: string
  classification?: string | null
  base_area?: string
}
export const rigSortOptions = [
  {value:"created_at",label:"Recently added"},
  { value: "number", label: "Rig" },
  { value: "nicknames", label: "Nickname" },
  { value: "classification", label: "Classification" },
  { value: "warehouse_id", label: "Home state" },
  { value: "base_area", label: "Base area" },
]
export function selectRigAccount(
  rigs: RigAccount[],
  search: string,
  warehouse: string,
  classification: string,
  sort: Sort,
) {
  const term = search.trim().toLowerCase()
  return sortRows(
    rigs.filter(
      (rig) =>
        (!warehouse || rig.warehouse_id === warehouse) &&
        (classification === "all" || (rig.classification || "") === classification) &&
        `${rigLabel(rig)} ${rigOptionLabel(rig)} ${rig.number} ${rig.legion_id || ""} ${(rig.nicknames || []).join(" ")} ${rigClassificationLabel(rig.classification)} ${rig.warehouse_id || ""} ${rig.base_area || ""}`
          .toLowerCase()
          .includes(term),
    ),
    sort,
    (rig, key) =>
      key === "number"
        ? rigLabel(rig)
        : key === "nicknames"
          ? rig.nicknames?.join(" · ")
          : key === "classification"
            ? rig.classification
              ? rigClassificationLabel(rig.classification)
              : null
            : rig[key as "warehouse_id" | "base_area"],
  )
}
