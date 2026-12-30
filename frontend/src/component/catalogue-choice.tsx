import { useQueryClient } from "@tanstack/react-query"
import { Body, Button, ErrorState, Field, H3, Loading, Row, useToast } from "component/ui"
import { spacing } from "design/theme"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { useState } from "react"
import { View } from "react-native"

const labels = {
  type: "Equipment type",
  identifier: "Equipment identifier",
  tool_category: "Tool category",
}
type Kind = keyof typeof labels
type Impact = {
  count: number
  review: string
  sample: { id: string; code: string; name: string }[]
}
const group = { flexWrap: "wrap" as const, gap: spacing.sm }

function Matches({
  names,
  value,
  onSelect,
  limit = 5,
}: {
  names: string[]
  value: string
  onSelect: (value: string) => void
  limit?: number
}) {
  const term = value.trim().toLowerCase()
  const matches = names
    .filter((name) => name.toLowerCase().includes(term))
    .sort((a, b) => a.toLowerCase().indexOf(term) - b.toLowerCase().indexOf(term))
  if (!matches.length) return null
  return (
    <Row style={group}>
      {matches.slice(0, limit).map((name) => (
        <Button key={name} variant="secondary" title={name} onPress={() => onSelect(name)} />
      ))}
    </Row>
  )
}

export function CatalogueSuggestion({
  kind,
  value,
  onSelect,
}: {
  kind: Exclude<Kind, "type">
  value: string
  onSelect: (value: string) => void
}) {
  const choices = useApi<string[]>("/catalogue-choice/" + kind)
  const names = choices.data || []
  if (names.includes(value)) return null
  return <Matches names={names} value={value} onSelect={onSelect} />
}

export function CatalogueManager() {
  const [kind, setKind] = useState<Kind>("type")
  return (
    <View style={{ gap: spacing.sm }}>
      <H3>Reassign or delete choices</H3>
      <Row style={group}>
        {(Object.keys(labels) as Kind[]).map((key) => (
          <Button
            key={key}
            variant={key === kind ? "primary" : "secondary"}
            title={labels[key]}
            onPress={() => setKind(key)}
          />
        ))}
      </Row>
      <ChoiceReview key={kind} kind={kind} />
    </View>
  )
}

function ChoiceReview({ kind }: { kind: Kind }) {
  const path = "/catalogue-choice/" + kind
  const choices = useApi<string[]>(path)
  const [filter, search] = useState("")
  const [name, select] = useState("")
  const [replacement, replace] = useState("")
  const [confirm, setConfirm] = useState("")
  const [busy, setBusy] = useState(false)
  const impact = useApi<Impact>(name ? path + "/impact?name=" + encodeURIComponent(name) : null)
  const preview = impact.data
  const query = useQueryClient()
  const toast = useToast()
  const remaining = (choices.data || []).filter((v) => v !== name)
  const reset = () => {
    select("")
    replace("")
    setConfirm("")
    search("")
  }
  async function submit() {
    if (!preview || busy) return
    const action = preview.count ? "reassign" : "delete"
    const message = preview.count
      ? `Reassign ${preview.count} from “${name}” to “${replacement.trim()}”`
      : `Delete “${name}”`
    if (confirm !== message) {
      setConfirm(message)
      return
    }
    setBusy(true)
    try {
      await api(path + "/manage", {
        method: "POST",
        body: { name, action, review: preview.review, replacement: replacement.trim() },
      })
      if (!preview.count) reset()
      toast(
        preview.count
          ? "Records updated. Review the unused choice before deleting it."
          : "Choice deleted"
      )
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update choice", "error")
    } finally {
      setConfirm("")
      await query.invalidateQueries()
      setBusy(false)
    }
  }
  if (choices.isLoading) return <Loading />
  if (choices.isError)
    return <ErrorState message={choices.error.message} onRetry={choices.refetch} />
  if (!name)
    return (
      <>
        <Field label="Find a choice to review" value={filter} onChangeText={search} />
        <Matches names={choices.data || []} value={filter} onSelect={select} limit={10} />
        {!choices.data?.some((v) => v.toLowerCase().includes(filter.trim().toLowerCase())) && (
          <Body>No matching choices</Body>
        )}
      </>
    )
  return (
    <>
      <H3>{name}</H3>
      {impact.isLoading ? (
        <Loading />
      ) : impact.isError ? (
        <ErrorState message={impact.error.message} onRetry={impact.refetch} />
      ) : (
        preview && (
          <>
            <Body>
              {preview.count} active records across all warehouses.{" "}
              {preview.count
                ? "Reassign these records before deleting this choice."
                : "This choice can be deleted."}
            </Body>
            {preview.sample.map((row) => (
              <Body key={row.id}>
                {row.code} · {row.name}
              </Body>
            ))}
            {!!preview.count && !confirm && (
              <>
                <Field
                  label={kind === "type" ? "Choose another existing type" : "Replacement"}
                  value={replacement}
                  maxLength={kind === "identifier" ? 100 : 80}
                  onChangeText={replace}
                />
                <Matches names={remaining} value={replacement} onSelect={replace} />
              </>
            )}
            {!!confirm && <Body>{confirm}?</Body>}
            <Button
              title={(confirm ? "Confirm " : "") + (preview.count ? "Reassign" : "Delete choice")}
              disabled={
                busy ||
                impact.isFetching ||
                (!!preview.count &&
                  (!replacement.trim() ||
                    replacement.trim().toLowerCase() === name.toLowerCase() ||
                    (kind === "type" && !remaining.includes(replacement.trim()))))
              }
              onPress={submit}
            />
          </>
        )
      )}
      <Button title="Cancel" variant="secondary" disabled={busy} onPress={reset} />
    </>
  )
}
