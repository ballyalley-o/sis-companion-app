import { Linking, View } from "react-native"
import { useRouter } from "expo-router"
import { Body, Button, Card, H3, Loading, Row, useToast } from "component/ui"
import { useApi } from "lib/hook"
import { PATH } from "route/path"

type Run = { operation: string; id: number; created_at: string; event: string; conclusion?: string; status: string }
const workflow = "https://github.com/ballyalley-o/sis-companion-app/actions/"

export function BackupPanel() {
  const router = useRouter()
  const toast = useToast()
  const history = useApi<{ connected: boolean; runs: Run[] }>("/admin/backup")
  const open = (path: string) => Linking.openURL(workflow + path).catch(() => toast("Could not open GitHub", "error"))
  return <View style={{ gap: 12 }}>
    <Card style={{ gap: 10 }}>
      <H3>Database & photos</H3>
      <Body>One encrypted snapshot covers MongoDB and the live photo bucket. The configured schedule is 2 am Brisbane time with 15 days of retention when enabled.</Body>
      <Body>Choose backup for a new snapshot or check to verify the repository. GitHub access is required.</Body>
      <Button title="Open backup workflow" icon="open-in-new" onPress={() => open("workflows/backup.yml")} />
    </Card>
    <Card style={{ gap: 8 }}>
      <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <H3>Workflow history</H3>
        <Button title="Refresh" variant="ghost" onPress={() => history.refetch()} />
      </Row>
      {history.isLoading ? <Loading /> : history.isError ? <Body>{history.error.message}</Body> :
        !history.data?.connected ? <Body>History is not connected. Check runs in GitHub.</Body> :
        !history.data.runs.length ? <Body>No runs found.</Body> :
        history.data.runs.map(run => <Button key={run.id} variant="secondary"
          title={`${new Date(run.created_at).toLocaleString()} · ${run.event === "schedule" ? "Nightly backup" : run.operation} · ${run.conclusion || run.status}`}
          onPress={() => open("runs/" + run.id)} />)}
      <Body>Only successful backup runs create snapshots. Open an older workflow to check which operation ran.</Body>
    </Card>
    <Card style={{ gap: 8 }}>
      <H3>Excel exports</H3>
      <Body>Download stock, tool, equipment or combined records for reporting. These files exclude photos and signatures and cannot restore the database.</Body>
      <Button title="Choose export" variant="secondary" onPress={() => router.push(PATH.EXPORT)} />
    </Card>
  </View>
}
