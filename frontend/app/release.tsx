import { ScrollView, View } from "react-native"
import { RELEASE } from "config/release.config"
import history from "config/release-history.json"
import { Body, Card, H3, Header, Label } from "component/ui"
import { spacing, useTheme } from "design/theme"
export default function ReleaseHistory() {
  const { colors } = useTheme()
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Header title="What's new" subtitle={`Version ${RELEASE.version} · Build ${RELEASE.build}`} />
      <ScrollView
        contentContainerStyle={{
          padding: spacing.lg,
          gap: spacing.lg,
          width: "100%",
          maxWidth: 900,
          alignSelf: "center",
        }}
      >
        <Card style={{ gap: spacing.sm }}>
          <H3>Current installation</H3>
          <Body>
            v{RELEASE.version} · {RELEASE.build}
          </Body>
          <Label>
            {RELEASE.commit?.slice(0, 7) || "Local development"}
            {RELEASE.dirty ? " · Modified locally" : ""}
          </Label>
          {RELEASE.builtAt && <Label>Built {new Date(RELEASE.builtAt).toLocaleString()}</Label>}
        </Card>
        {history.map((item) => (
          <Card key={item.version} style={{ gap: spacing.sm }}>
            <Label>
              v{item.version} · {item.date || "Earlier release"}
            </Label>
            <H3>{item.title}</H3>
            {item.notes.map((note) => (
              <Body key={note}>• {note}</Body>
            ))}
          </Card>
        ))}
      </ScrollView>
    </View>
  )
}
