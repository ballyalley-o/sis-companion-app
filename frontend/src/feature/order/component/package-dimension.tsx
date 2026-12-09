import { View } from "react-native"
import { Body, Button, Card, Field, H3, Row } from "component/ui"
import { spacing, useTheme } from "design/theme"
import { PackageDimension, PackageKind } from "lib/type/order"
import {
  PACKAGE_LABEL,
  PackageCounts,
  PackageDraft,
  packageDimensionLabel,
  readPackageDimensions,
} from "feature/order/model/package-dimension"

export function PackageDimensionEditor({
  value,
  counts,
  onChange,
}: {
  value: PackageDraft[]
  counts: PackageCounts
  onChange: (rows: PackageDraft[]) => void
}) {
  const { colors } = useTheme()
  return (
    <View style={{ gap: spacing.md }} testID="order-package-dimensions">
      <H3>Package dimensions (mm)</H3>
      <Body>
        Set packing counts above, then add measurements for each individual package. Dimensions are
        optional; each recorded package needs all three measurements.
      </Body>
      <Row style={{ flexWrap: "wrap" }}>
        {(Object.keys(PACKAGE_LABEL) as PackageKind[]).map((kind) => (
          <Button
            key={kind}
            testID={`package-add-${kind}`}
            title={`Measure ${PACKAGE_LABEL[kind].toLowerCase()}`}
            variant="secondary"
            disabled={
              value.length >= 1000 ||
              !Number.isInteger(counts[kind]) ||
              counts[kind] <= value.filter((row) => row.kind === kind).length
            }
            onPress={() => {
              let number = 1
              while (value.some((row) => row.kind === kind && row.package_number === number))
                number++
              onChange([
                ...value,
                { kind, package_number: number, length_mm: "", width_mm: "", height_mm: "" },
              ])
            }}
          />
        ))}
      </Row>
      {value.map((row, index) => (
        <Card key={`${row.kind}:${row.package_number}`} style={{ gap: spacing.sm }}>
          <H3>
            {PACKAGE_LABEL[row.kind]} {row.package_number}
          </H3>
          {row.package_number > counts[row.kind] && (
            <Body style={{ color: colors.error }}>
              This package is outside the current packing count. Remove its measurements or restore
              the count.
            </Body>
          )}
          <Row style={{ flexWrap: "wrap" }}>
            {(["length_mm", "width_mm", "height_mm"] as const).map((key) => (
              <View key={key} style={{ flex: 1, minWidth: 120 }}>
                <Field
                  testID={`package-${row.kind}-${row.package_number}-${key}`}
                  label={`${key.split("_")[0]} (mm)`}
                  value={row[key]}
                  keyboardType="decimal-pad"
                  onChangeText={(text) =>
                    onChange(
                      value.map((item, i) => (i === index ? { ...item, [key]: text } : item)),
                    )
                  }
                />
              </View>
            ))}
          </Row>
          <Button
            title="Remove measurements"
            variant="ghost"
            onPress={() => onChange(value.filter((_, i) => i !== index))}
          />
        </Card>
      ))}
      <PackageDimensionRecord
        rows={value.flatMap((row) => {
          try {
            return readPackageDimensions([row], counts)
          } catch {
            return []
          }
        })}
      />
    </View>
  )
}

export function PackageDimensionRecord({ rows }: { rows?: PackageDimension[] }) {
  if (!rows?.length) return null
  return (
    <View style={{ gap: spacing.sm }}>
      <Body style={{ fontWeight: "700" }}>Recorded package dimensions · L × W × H</Body>
      {rows.map((row) => (
        <Body key={`${row.kind}:${row.package_number}`}>{packageDimensionLabel(row)}</Body>
      ))}
    </View>
  )
}
