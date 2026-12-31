import { PageNumber } from "component/table/page-number"
import { Body, Button, Card, ErrorState, Field, H3, Loading, Row, useToast } from "component/ui"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { useState } from "react"
import { Switch, View } from "react-native"

type Policy = { name: string; denied: string[] }
type Member = { id: string; name: string; access_policy?: Policy }
type Data = { members: Member[]; actions: Record<string, string> }

export function AccessPolicy({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  const result = useApi<Data>(open ? "/admin/access" : null)
  const member = result.data?.members.find((m) => m.id === id)
  return (
    <View style={{ gap: 8 }}>
      <Button
        compact
        title={open ? "Close permissions" : "Custom permissions"}
        variant="secondary"
        onPress={() => setOpen(!open)}
      />
      {open &&
        (result.isError ? (
          <ErrorState message={result.error.message} onRetry={result.refetch} />
        ) : result.data && member ? (
          <PolicyForm
            key={id}
            member={member}
            data={result.data}
            saved={() => {
              void result.refetch()
              setOpen(false)
            }}
          />
        ) : (
          <Loading />
        ))}
    </View>
  )
}

function PolicyForm({ member, data, saved }: { member: Member; data: Data; saved: () => void }) {
  const [policy, setPolicy] = useState<Policy>(member.access_policy || { name: "", denied: [] })
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const entries = Object.entries(data.actions)
    .filter(([key, label]) =>
      (key + " " + label).toLowerCase().includes(search.trim().toLowerCase())
    )
    .sort(([a], [b]) => a.split(" ")[1].localeCompare(b.split(" ")[1]))
  const templates = data.members.filter((m) => m.id !== member.id && m.access_policy?.name)
  const save = async () => {
    setBusy(true)
    try {
      await api("/admin/access/" + member.id, { method: "PUT", body: policy })
      toast("Permissions saved")
      saved()
    } catch (error) {
      toast((error as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card style={{ gap: 8 }}>
      <H3>Permission policy · {policy.denied.length} denied</H3>
      <Body>
        Turn on a restriction to deny that action. All other actions follow the saved role and
        warehouse. Save permissions separately.
      </Body>
      <Field
        label="Policy name"
        value={policy.name}
        onChangeText={(name) => setPolicy({ ...policy, name })}
      />
      {!!templates.length && (
        <Row style={{ flexWrap: "wrap" }}>
          {templates.map((m) => (
            <Button
              key={m.id}
              compact
              variant="ghost"
              title={"Copy " + m.access_policy!.name + " · " + m.name}
              onPress={() => setPolicy(m.access_policy!)}
            />
          ))}
        </Row>
      )}
      <Field
        label="Search actions"
        value={search}
        onChangeText={(s) => {
          setSearch(s)
          setPage(1)
        }}
      />
      {entries.slice((page - 1) * 6, page * 6).map(([key, label]) => (
        <Row key={key}>
          <View style={{ flex: 1 }}>
            <Body>{label}</Body>
            <Body>
              {key
                .split(" ")[1]
                .split("/")
                .slice(2)
                .filter((segment) => !segment.startsWith("{"))
                .map((segment) => segment.replaceAll("-", " "))
                .join(" › ")}{" "}
              ·{" "}
              {
                (
                  {
                    GET: "View",
                    POST: "Submit",
                    PUT: "Update",
                    PATCH: "Change",
                    DELETE: "Archive",
                  } as Record<string, string>
                )[key.split(" ")[0]]
              }
            </Body>
          </View>
          <Switch
            accessibilityLabel={"Deny " + key}
            value={policy.denied.includes(key)}
            onValueChange={(deny) =>
              setPolicy({
                ...policy,
                denied: deny ? [...policy.denied, key] : policy.denied.filter((k) => k !== key),
              })
            }
          />
        </Row>
      ))}
      <PageNumber page={page} pages={Math.ceil(entries.length / 6)} onChange={setPage} />
      <Button
        compact
        title="Use role defaults"
        variant="ghost"
        onPress={() => setPolicy({ name: "", denied: [] })}
      />
      <Button compact title="Save permissions" loading={busy} onPress={save} />
    </Card>
  )
}
