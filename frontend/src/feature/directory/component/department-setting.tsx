import { useState } from "react"
import { View } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import { Body, Button, Card, ErrorState, Field, H3, Loading, useToast } from "component/ui"
import { TermEditor } from "component/term-editor"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { spacing } from "design/theme"

type Department = { name: string; nicknames: string[] }
export function DepartmentSetting() {
  const data = useApi<Department[]>("/department")
  const [name, setName] = useState("")
  const [nicknames, setNicknames] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const query = useQueryClient()
  const toast = useToast()
  const save = async () => {
    if (busy || !name.trim()) return
    setBusy(true)
    try {
      await api("/department", { method: "POST", body: { name, nicknames } })
      await query.invalidateQueries()
      setName("")
      setNicknames([])
      toast("Department saved")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save department", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card style={{ gap: spacing.md }} testID="department-setting">
      <H3>Department</H3>
      <Body>
        Administrators can add a department or edit its nicknames. Existing names remain stable for
        request history.
      </Body>
      {data.isLoading ? (
        <Loading />
      ) : data.isError ? (
        <ErrorState message={data.error.message} onRetry={data.refetch} />
      ) : (
        <View style={{ gap: spacing.sm }}>
          {(data.data || []).map((item) => (
            <Button
              key={item.name}
              title={[item.name, ...item.nicknames].join(" · ")}
              variant="secondary"
              disabled={busy}
              onPress={() => {
                setName(item.name)
                setNicknames(item.nicknames)
              }}
            />
          ))}
        </View>
      )}
      <Field
        label="Department name"
        value={name}
        onChangeText={setName}
        editable={!busy}
        maxLength={80}
      />
      <TermEditor
        label="Department nicknames"
        values={nicknames}
        onChange={setNicknames}
        disabled={busy}
      />
      <Button
        title="Save department"
        testID="department-save"
        disabled={!name.trim()}
        loading={busy}
        onPress={save}
      />
    </Card>
  )
}
