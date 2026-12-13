import { ScrollView, View } from "react-native"
import { Body, Card, H3, Label, Row } from "component/ui"
import { spacing, useTheme } from "design/theme"
import { NetBar } from "feature/usage/component/net-bar"
import type { Material, Period, Report } from "feature/usage/model/type"
import { usageNumber as number } from "feature/usage/model/format"

export function UsageCharts({
  data,
  selected,
  period,
  desktop,
}: {
  data: Pick<Report, "ranking" | "trend" | "unit">
  selected?: Material
  period: Period
  desktop: boolean
}) {
  const { colors } = useTheme()
  const rankingMax = Math.max(1, ...data.ranking.map((value) => Math.abs(value.net)))
  const trendMax = Math.max(1, ...data.trend.flatMap((value) => [value.issued, value.returned]))
  return (
    <View
      style={{
        flexDirection: desktop ? "row" : "column",
        gap: spacing.md,
      }}
    >
      <Card style={{ flex: 1, minWidth: 0, gap: spacing.md }}>
        <H3>Which rig has the highest net issue?</H3>
        <Label>
          {selected?.name} · {data.unit || "Select a single-unit material"}
        </Label>
        <Body>Left of centre = net returns · right = net issued</Body>
        {data.ranking.slice(0, 10).map((value, index) => (
          <View key={value.rig_id} style={{ gap: 6 }}>
            <Row
              style={{
                justifyContent: "space-between",
                flexWrap: "wrap",
              }}
            >
              <Body>
                {index + 1}. {value.rig}
              </Body>
              <Body>
                {number(value.net)} {value.unit}
              </Body>
            </Row>
            <NetBar value={value.net} maximum={rankingMax} />
            <Label>
              {number(value.issued)} issued · {number(value.returned)} returned
            </Label>
          </View>
        ))}
        {data.ranking.length > 10 && (
          <Label>Top 10 shown. All rigs appear in the detail below.</Label>
        )}
      </Card>
      <Card style={{ flex: 1, minWidth: 0, gap: spacing.md }}>
        <H3>Issue and return trend</H3>
        <Row style={{ flexWrap: "wrap" }}>
          <Body style={{ color: colors.info }}>■ Issued</Body>
          <Body style={{ color: colors.success }}>■ Returned</Body>
        </Row>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator
          contentContainerStyle={{
            alignItems: "flex-end",
            gap: 8,
            minHeight: 210,
          }}
        >
          {data.trend.map((value) => (
            <View
              key={value.period}
              accessible
              accessibilityLabel={`${value.period}: ${value.issued} issued, ${value.returned} returned, ${value.net} net ${data.unit || ""}`}
              style={{ width: 44, gap: 8 }}
            >
              <View
                style={{
                  height: 130,
                  flexDirection: "row",
                  alignItems: "flex-end",
                  justifyContent: "center",
                  gap: 3,
                }}
              >
                <View
                  style={{
                    width: 15,
                    height: (value.issued / trendMax) * 130,
                    backgroundColor: colors.info,
                  }}
                />
                <View
                  style={{
                    width: 15,
                    height: (value.returned / trendMax) * 130,
                    backgroundColor: colors.success,
                  }}
                />
              </View>
              <Label>{value.period.slice(period === "year" ? 5 : 8)}</Label>
              <Body style={{ fontSize: 11 }}>{number(value.net)}</Body>
            </View>
          ))}
        </ScrollView>
        <Body>
          Scroll to view all {period === "year" ? "months" : "days"}. Figures below each date show
          net issued.
        </Body>
      </Card>
    </View>
  )
}
