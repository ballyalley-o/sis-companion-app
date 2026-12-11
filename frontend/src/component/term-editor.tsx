import { useState } from "react"
import { Pressable, View } from "react-native"
import { Body, Button, Field, Icon, Label, Row } from "component/ui"
import { spacing, useTheme } from "design/theme"

export function TermEditor({
  label,
  values,
  onChange,
  disabled = false,
}: {
  label: string
  values: string[]
  onChange: (values: string[]) => void
  disabled?: boolean
}) {
  const { colors } = useTheme()
  const [text, setText] = useState("")
  const [error, setError] = useState("")
  const add = () => {
    const value = text.trim()
    if (!value) return
    if (value.length > 80 || values.length >= 20)
      return setError("Use up to 20 terms, each at most 80 characters.")
    if (!values.some((item) => item.toLowerCase() === value.toLowerCase()))
      onChange([...values, value])
    setText("")
    setError("")
  }
  return (
    <View style={{ gap: spacing.sm }}>
      <Label>{label} · optional</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
        {values.map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${value}`}
            disabled={disabled}
            onPress={() => onChange(values.filter((item) => item !== value))}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surfaceTertiary,
              borderRadius: 6,
              maxWidth: "100%",
              flexShrink: 1,
            }}
          >
            <Body style={{ fontSize: 13, flexShrink: 1 }}>{value}</Body>
            <Icon name="close" size={14} color={colors.muted} />
          </Pressable>
        ))}
      </View>
      <Row>
        <View style={{ flex: 1 }}>
          <Field
            accessibilityLabel={label}
            value={text}
            editable={!disabled}
            onChangeText={setText}
            onSubmitEditing={add}
            placeholder="Type a term and add"
            maxLength={80}
          />
        </View>
        <Button title="Add" variant="secondary" disabled={disabled || !text.trim()} onPress={add} />
      </Row>
      {!!error && <Body style={{ color: colors.error }}>{error}</Body>}
    </View>
  )
}
