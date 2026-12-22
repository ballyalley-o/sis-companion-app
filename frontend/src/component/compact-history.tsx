import { useState, type ReactNode } from "react"
import { View } from "react-native"
import { Button } from "component/ui"
export function CompactHistory({
  title,
  count,
  children,
}: {
  title: string
  count: number
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <View style={{ gap: 4, marginTop: 12 }}>
      <Button
        compact
        variant="ghost"
        title={`${open ? "Hide" : "Show"} ${title} · ${count}`}
        onPress={() => setOpen((value) => !value)}
      />
      {open && children}
    </View>
  )
}
