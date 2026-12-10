import { DetailDrawer } from "component/detail-drawer"
import type { ComponentProps } from "react"
export function CountItemDrawer(props: ComponentProps<typeof DetailDrawer>) {
  return <DetailDrawer {...props} label="Count item" testID="count-item-drawer" />
}
