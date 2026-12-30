import type { ReactNode } from "react"
import { Alert, Pressable } from "react-native"

export type TipProps = { name: string; detail: string; children: ReactNode }

export function AccessoryTip({ name, detail, children }: TipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name + ", " + detail}
      onPress={(event) => {
        event.stopPropagation()
        Alert.alert(name, detail)
      }}
    >
      {children}
    </Pressable>
  )
}
