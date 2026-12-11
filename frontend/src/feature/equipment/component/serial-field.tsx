import { useState, useEffect, useRef } from "react"
import { View } from "react-native"
import { api } from "lib/api"
import { Body, Button, Field, Row, useToast } from "component/ui"
export function SerialField({
  value,
  generated,
  onChange,
  onGenerated,
  onBusyChange,
  testID = "equipment-serial",
}: {
  value: string
  generated: boolean
  onChange: (value: string) => void
  onGenerated: (serial: string, token: string) => void
  onBusyChange?: (busy: boolean) => void
  testID?: string
}) {
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      onBusyChange?.(false)
    }
  }, [onBusyChange])
  async function generate() {
    if (busy) return
    setBusy(true)
    onBusyChange?.(true)
    try {
      const result = await api<{ serial_number: string; serial_reference_token: string }>(
        "/equipment/serial-reference",
        { method: "POST", body: {} },
      )
      if (active.current) onGenerated(result.serial_number, result.serial_reference_token)
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not generate serial", "error")
    } finally {
      setBusy(false)
      onBusyChange?.(false)
    }
  }
  return (
    <View style={{ gap: 4 }}>
      <Row style={{ alignItems: "flex-end", flexWrap: "wrap", gap: 8 }}>
        <View style={{ flex: 1, minWidth: 150 }}>
          <Field
            testID={testID}
            label="Serial no."
            value={value}
            editable={!generated && !busy}
            onChangeText={onChange}
            maxLength={100}
            style={{ minHeight: 44, fontSize: 15 }}
          />
        </View>
        <Button
          testID={`${testID}-generate`}
          title={generated ? "Regenerate" : "Generate"}
          icon="autorenew"
          loading={busy}
          disabled={!generated && Boolean(value.trim())}
          variant="secondary"
          style={{ minHeight: 44, paddingVertical: 6, paddingHorizontal: 10 }}
          onPress={() => {
            void generate()
          }}
        />
        {generated && (
          <Button title="Use manual" variant="ghost" disabled={busy} onPress={() => onChange("")} />
        )}
      </Row>
      {generated && (
        <Body style={{ fontSize: 12 }}>
          Internal SIS reference; this exact value is saved with the equipment.
        </Body>
      )}
    </View>
  )
}
