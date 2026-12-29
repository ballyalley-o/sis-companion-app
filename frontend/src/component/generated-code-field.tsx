import { Field, IconButton, useToast } from "component/ui"
import { useEffect, useRef, useState, type ComponentProps } from "react"
import { View } from "react-native"

type Props = Omit<ComponentProps<typeof Field>, "value" | "onChangeText"> & {
  value: string
  generateCode: () => Promise<string>
  generationKey: string
  generateLabel: string
  canGenerate?: boolean
  onChangeText: (value: string) => void
}

export function GeneratedCodeField({
  value,
  onChangeText,
  generateCode,
  generationKey,
  generateLabel,
  canGenerate = true,
  editable = true,
  testID,
  ...props
}: Props) {
  const [generating, setGenerating] = useState(false)
  const valueRef = useRef(value)
  const contextRef = useRef(generationKey)
  contextRef.current = generationKey
  const active = useRef(true)
  const inFlight = useRef(false)
  const toast = useToast()
  valueRef.current = value
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const generate = async () => {
    if (!editable || !canGenerate || inFlight.current) return
    const previous = valueRef.current
    const context = contextRef.current
    inFlight.current = true
    setGenerating(true)
    try {
      const result = await generateCode()
      if (active.current && valueRef.current === previous && contextRef.current === context)
        onChangeText(result)
    } catch (error) {
      if (active.current)
        toast(error instanceof Error ? error.message : "Could not generate a code", "error")
    } finally {
      inFlight.current = false
      if (active.current) setGenerating(false)
    }
  }
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Field
          {...props}
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          editable={editable && !generating}
        />
      </View>
      <IconButton
        label={generating ? "Generating…" : generateLabel}
        testID={`${testID || "sku"}-generate`}
        icon="auto-fix"
        disabled={!editable || !canGenerate || generating}
        onPress={generate}
      />
    </View>
  )
}
