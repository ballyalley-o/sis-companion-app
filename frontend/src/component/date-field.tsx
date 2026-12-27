import { useRef, useState, type ComponentRef, type ComponentProps } from "react"
import { Pressable, View } from "react-native"
import { Body, Button, Field, H3, Icon, Label, Row } from "component/ui"
import { CalendarDialog } from "component/calendar-dialog"
import { useDensity, useTheme } from "design/theme"
import { calendarCells, displayDate, monthName, parseDate } from "feature/date/model/date"
export function DateField({
  label,
  value = "",
  onChangeText,
  testID,
  editable = true,
}: ComponentProps<typeof Field>) {
  const d = useDensity()
  const { colors } = useTheme(),
    [open, setOpen] = useState(false),
    [manual, setManual] = useState("")
  const [month, setMonth] = useState(() => new Date().getMonth()),
    [year, setYear] = useState(() => new Date().getFullYear())
  const anchor = useRef<ComponentRef<typeof View>>(null)
  const [position, setPosition] = useState({ x: 0, y: 0, width: 0, height: 0 })
  const start = () => {
    anchor.current?.measureInWindow((x, y, width, height) => setPosition({ x, y, width, height }))
    const selected = parseDate(value)
    if (selected) {
      setYear(Number(selected.slice(0, 4)))
      setMonth(Number(selected.slice(5, 7)) - 1)
    }
    setManual(displayDate(value))
    setOpen(true)
  }
  const move = (delta: number) => {
    const next = new Date(Date.UTC(year, month + delta, 1))
    setYear(next.getUTCFullYear())
    setMonth(next.getUTCMonth())
  }
  const choose = (iso: string) => {
    onChangeText?.(iso)
    setOpen(false)
  }
  return (
    <View ref={anchor} style={{ gap: 6 }}>
      {!!label && <Label>{label.replace(/,? ?YYYY-MM-DD/g, "").replace(/\(\)/g, "")}</Label>}
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label || "Date"}: ${displayDate(value) || "Select date"}`}
        disabled={!editable}
        onPress={start}
        style={{
          minHeight: d.field,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceTertiary,
          paddingVertical: 4,
          paddingHorizontal: d.inset,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Body>{displayDate(value) || "DD-Mon-YYYY"}</Body>
        <Icon name="calendar-month-outline" size={d.icon} color={colors.onSurface} />
      </Pressable>
      <CalendarDialog visible={open} position={position} onClose={() => setOpen(false)}>
        <H3>{label?.replace(/,? ?YYYY-MM-DD/g, "").replace(/\(\)/g, "") || "Select date"}</H3>
        <Row style={{ justifyContent: "space-between" }}>
          <Button
            testID="calendar-prev"
            title="Previous"
            variant="ghost"
            onPress={() => move(-1)}
          />
          <Body>
            {monthName[month]} {year}
          </Body>
          <Button testID="calendar-next" title="Next" variant="ghost" onPress={() => move(1)} />
        </Row>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <View key={day} style={{ width: "14.28%", alignItems: "center", padding: 4 }}>
              <Label>{day}</Label>
            </View>
          ))}
          {calendarCells(year, month).map((day, index) => (
            <View key={day || `blank-${index}`} style={{ width: "14.28%", padding: 2 }}>
              {day && (
                <Pressable
                  testID={`calendar-day-${day}`}
                  accessibilityRole="button"
                  accessibilityLabel={displayDate(day)}
                  onPress={() => choose(day)}
                  style={{
                    minHeight: 40,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: day === value ? colors.selection : colors.surfaceSecondary,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <Body>{Number(day.slice(-2))}</Body>
                </Pressable>
              )}
            </View>
          ))}
        </View>
        <Field
          testID="calendar-manual"
          label="Enter date (DD-Mon-YYYY)"
          value={manual}
          onChangeText={setManual}
          placeholder="16-Dec-2026"
        />
        <Button
          testID="calendar-apply"
          title="Use date"
          disabled={!parseDate(manual)}
          onPress={() => {
            const iso = parseDate(manual)
            if (iso) choose(iso)
          }}
        />
        <Button
          title="Clear date"
          variant="ghost"
          onPress={() => {
            onChangeText?.("")
            setOpen(false)
          }}
        />
        <Button title="Cancel" variant="ghost" onPress={() => setOpen(false)} />
      </CalendarDialog>
    </View>
  )
}
