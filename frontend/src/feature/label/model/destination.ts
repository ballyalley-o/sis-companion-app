import { PATH } from "route/path"

export type LabelTarget = {
  type: "bin" | "equipment" | "product" | "tool"
  id: string
  code: string
}

export function labelDestination({ type, id, code }: LabelTarget) {
  switch (type) {
    case "bin":
      return { pathname: PATH.BIN_DETAIL, params: { id, view: "1" } } as const
    case "tool":
      return { pathname: PATH.TAB_TOOL, params: { code } } as const
    case "equipment":
      return { pathname: PATH.EQUIPMENT_DETAIL, params: { id } } as const
    case "product":
      return { pathname: PATH.PRODUCT_DETAIL, params: { id } } as const
  }
}
