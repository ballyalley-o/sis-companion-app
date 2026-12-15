import { useState } from "react"
import { Platform, Pressable, ScrollView, View } from "react-native"
import { Image } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import { fileUrl, uploadPhoto } from "lib/api"
import { Body, Button, H3, Label, Row, Sheet, useToast } from "component/ui"
import { spacing, useTheme } from "design/theme"

export function equipmentReferencePaths(
  equipment: { reference_photos?: string[]; photo_path?: string } | null | undefined,
): string[] {
  return equipment?.reference_photos?.length
    ? equipment.reference_photos
    : equipment?.photo_path
      ? [equipment.photo_path]
      : []
}
export function ReferencePhoto({
  paths,
  onChange,
  onBusyChange,
  disabled = false,
  purpose = "equipment",
}: {
  paths: string[]
  purpose?: "equipment" | "storage"
  onChange?: (paths: string[]) => void | Promise<void>
  onBusyChange?: (busy: boolean) => void
  disabled?: boolean
}) {
  const { colors } = useTheme()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  async function pick(camera: boolean) {
    if (busy || disabled || paths.length >= 12 || !onChange) return
    try {
      if (camera && Platform.OS !== "web") {
        const permission = await ImagePicker.requestCameraPermissionsAsync()
        if (!permission.granted) throw new Error("Allow camera access, or choose Upload photos")
      }
      const result = camera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            allowsMultipleSelection: true,
            selectionLimit: 12 - paths.length,
            quality: 0.8,
          })
      if (result.canceled) return
      setBusy(true)
      onBusyChange?.(true)
      const next = [...paths]
      let uploadError: unknown
      for (const asset of result.assets.slice(0, 12 - paths.length)) {
        try {
          next.push(await uploadPhoto(asset.uri))
        } catch (error) {
          uploadError = error
          break
        }
      }
      if (next.length > paths.length) await onChange(next)
      if (uploadError) throw uploadError
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add reference photos", "error")
    } finally {
      setBusy(false)
      onBusyChange?.(false)
    }
  }
  async function remove(path: string) {
    if (busy || disabled || !onChange) return
    setBusy(true)
    onBusyChange?.(true)
    try {
      await onChange(paths.filter((value) => value !== path))
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not remove photo", "error")
    } finally {
      setBusy(false)
      onBusyChange?.(false)
    }
  }
  return (
    <View style={{ gap: spacing.sm }} testID={`${purpose}-reference-gallery`}>
      <H3>Reference photos</H3>
      <Body style={{ fontSize: 13 }}>
        {purpose === "storage"
          ? "Photograph the pallet, its contents and identifying labels."
          : "Use these photos to identify the equipment and how its complete kit should look. Sign-out condition photos are recorded separately."}
      </Body>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        contentContainerStyle={{ gap: spacing.sm }}
      >
        {paths.map((path, index) => (
          <View key={path} style={{ width: 148, gap: 4 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View reference photo ${index + 1}`}
              onPress={() => setPreview(path)}
              testID={`${purpose}-reference-photo-${index}`}
            >
              <Image
                source={{ uri: fileUrl(path) }}
                accessibilityLabel={`${purpose === "storage" ? "Storage" : "Equipment"} reference ${index + 1}`}
                style={{ width: 148, height: 120, borderWidth: 1, borderColor: colors.border }}
                contentFit="contain"
              />
            </Pressable>
            <Label>{index === 0 ? "Cover photo" : `Photo ${index + 1}`}</Label>
            {onChange && (
              <Button
                title="Remove"
                variant="ghost"
                disabled={busy || disabled}
                onPress={() => {
                  void remove(path)
                }}
              />
            )}
          </View>
        ))}
      </ScrollView>
      {!paths.length && <Label>No reference photos added yet.</Label>}
      {onChange && (
        <Row style={{ flexWrap: "wrap" }}>
          <Button
            testID={`${purpose}-reference-upload`}
            title="Upload photos"
            icon="image-multiple"
            variant="secondary"
            loading={busy}
            disabled={disabled || paths.length >= 12}
            onPress={() => {
              void pick(false)
            }}
          />
          <Button
            title="Take photo"
            icon="camera"
            variant="ghost"
            disabled={busy || disabled || paths.length >= 12}
            onPress={() => {
              void pick(true)
            }}
          />
          <Label>{paths.length}/12 photos</Label>
        </Row>
      )}
      <Sheet visible={!!preview} onClose={() => setPreview(null)}>
        <H3>{purpose === "storage" ? "Storage photo" : "Equipment reference"}</H3>
        {preview && (
          <Image
            source={{ uri: fileUrl(preview) }}
            style={{ width: "100%", height: 420 }}
            contentFit="contain"
          />
        )}
        <Button title="Close photo" onPress={() => setPreview(null)} />
      </Sheet>
    </View>
  )
}
