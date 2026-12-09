import { useRef, useState } from "react"
import { Linking, Platform, View } from "react-native"
import { CameraView, useCameraPermissions } from "expo-camera"
import { Body, Button, Field, H3, Row } from "component/ui"
import { spacing } from "design/theme"
import { consignmentValue } from "feature/order/model/consignment"

export function ConsignmentScanner({
  initial,
  onUse,
  onCancel,
}: {
  initial: string
  onUse: (value: string) => void
  onCancel: () => void
}) {
  const [permission, requestPermission] = useCameraPermissions({ get: false })
  const [value, setValue] = useState(initial)
  const [active, setActive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const lock = useRef(false)
  async function start() {
    setBusy(true)
    setError("")
    try {
      const access = permission?.granted ? permission : await requestPermission()
      if (!access.granted) {
        setError(
          "Camera access is blocked. Allow camera access in your device or browser settings, or enter the number below.",
        )
        return
      }
      lock.current = false
      setActive(true)
    } catch {
      setError("Camera is unavailable. Check camera permissions or enter the number below.")
    } finally {
      setBusy(false)
    }
  }
  function scanned(raw: string) {
    if (lock.current) return
    lock.current = true
    setActive(false)
    try {
      setValue(consignmentValue(raw))
      setError("")
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not read this label")
    }
  }
  function useValue() {
    try {
      const code = consignmentValue(value)
      setActive(false)
      onUse(code)
    } catch (error) {
      setError(error instanceof Error ? error.message : "Check the consignment number")
    }
  }
  return (
    <View style={{ gap: spacing.md }} testID="consignment-scanner">
      <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <H3>Scan consignment</H3>
        <Button title="Cancel" variant="ghost" onPress={onCancel} />
      </Row>
      <Body>
        Scan the carrier barcode or QR code. Check the result is the consignment number before using
        it.
      </Body>
      {active && (
        <View style={{ height: 260, width: "100%", overflow: "hidden" }}>
          <CameraView
            testID="consignment-camera"
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: [
                "qr",
                "code128",
                "code39",
                "code93",
                "itf14",
                "pdf417",
                "datamatrix",
                "aztec",
                "ean13",
                "ean8",
                "upc_a",
                "upc_e",
                "codabar",
              ],
            }}
            onBarcodeScanned={(result) => scanned(result.data)}
            onMountError={() => {
              setActive(false)
              setError("Could not open the camera. Try again or enter the number below.")
            }}
          />
        </View>
      )}
      <Button
        testID="consignment-start-camera"
        title={active ? "Restart camera" : "Start camera / scan again"}
        icon="barcode-scan"
        variant="secondary"
        loading={busy}
        onPress={() => {
          void start()
        }}
      />
      {!!error && (
        <View accessibilityRole="alert">
          <Body>{error}</Body>
        </View>
      )}
      {permission && !permission.granted && !permission.canAskAgain && Platform.OS !== "web" && (
        <Button
          title="Open camera settings"
          variant="ghost"
          onPress={() => {
            void Linking.openSettings()
          }}
        />
      )}
      <Field
        testID="consignment-scan-value"
        label="Scanned number / manual entry"
        value={value}
        onChangeText={(next) => {
          lock.current = true
          setActive(false)
          setValue(next)
          setError("")
        }}
        maxLength={160}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Scan, type, or use a barcode scanner"
      />
      <Body>A USB or Bluetooth barcode scanner can also enter its value into this field.</Body>
      <Button
        testID="consignment-use-value"
        title="Use this consignment number"
        disabled={!value.trim()}
        onPress={useValue}
      />
    </View>
  )
}
