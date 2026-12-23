import { useEffect, useRef, useState, type ComponentProps } from "react"
import { View } from "react-native"
import { Button, Field, useToast } from "component/ui"
import { productService } from "feature/product/service/product"

type Props = Omit<ComponentProps<typeof Field>, "value" | "onChangeText"> & {
  value: string
  onChangeText: (value: string) => void
}

export function SkuField({ value, onChangeText, editable = true, testID, ...props }: Props) {
  const [generating, setGenerating] = useState(false)
  const valueRef = useRef(value)
  const active = useRef(true)
  const inFlight = useRef(false)
  const toast = useToast()
  valueRef.current = value
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  const generate = async () => {
    if (!editable || inFlight.current) return
    const previous = valueRef.current
    inFlight.current = true
    setGenerating(true)
    try {
      const result = await productService.generateSku()
      if (active.current && valueRef.current === previous) onChangeText(result.sku)
    } catch (error) {
      if (active.current) toast(error instanceof Error ? error.message : "Could not generate a SKU", "error")
    } finally {
      inFlight.current = false
      if (active.current) setGenerating(false)
    }
  }
  return (
    <View style={{ gap: 4 }}>
      <Field {...props} testID={testID} value={value} onChangeText={onChangeText} editable={editable && !generating} />
      <Button
        title={generating ? "Generating…" : "Generate SKU"}
        testID={`${testID || "sku"}-generate`}
        variant="ghost"
        icon="auto-fix"
        disabled={!editable || generating}
        onPress={generate}
      />
    </View>
  )
}
