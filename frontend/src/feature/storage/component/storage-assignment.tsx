import { useEffect, useState } from "react"
import { Body, Button, ChipRow, ErrorState, Field, Label, Loading } from "component/ui"
import { useApi } from "lib/hook"
import { rigOptionLabel } from "feature/rig/model/label"

export function StorageAssignment({
  warehouse,
  value,
  onChange,
  onLabelChange,
  onValidChange,
}: {
  warehouse: string
  value: { rig_id: string | null; department: string | null }
  onChange: (value: { rig_id: string | null; department: string | null }) => void
  onLabelChange: (label: string) => void
  onValidChange: (valid: boolean) => void
}) {
  const options = useApi<{
    rigs: { id: string; number: string; active?: boolean; nicknames?: string[] }[]
    departments: string[]
  }>(`/request-options?warehouse_id=${encodeURIComponent(warehouse)}`)
  const [kind, setKind] = useState(value.rig_id ? "rig" : value.department ? "department" : "none")
  const [search, setSearch] = useState("")
  const selected = options.data?.rigs.find((rig) => rig.id === value.rig_id)
  const choices =
    kind === "rig"
      ? (options.data?.rigs || [])
          .filter((rig) => rig.active !== false)
          .map((rig) => ({
            value: rig.id,
            label: rigOptionLabel(rig),
            search: [rigOptionLabel(rig), rig.number, ...(rig.nicknames || [])].join(" "),
          }))
      : (options.data?.departments || []).map((name) => ({
          value: name,
          label: name,
          search: name,
        }))
  useEffect(() => {
    onLabelChange(
      value.department ||
        (selected ? rigOptionLabel(selected) : value.rig_id ? "Selected rig" : "Unassigned"),
    )
    onValidChange(kind === "none" || Boolean(kind === "rig" ? value.rig_id : value.department))
  }, [kind, value.rig_id, value.department, selected, onLabelChange, onValidChange])
  return (
    <>
      <Label>Allocate storage (optional)</Label>
      <ChipRow
        testIDPrefix="storage-assignment"
        value={kind}
        onChange={(next) => {
          setKind(next)
          setSearch("")
          onChange({ rig_id: null, department: null })
        }}
        options={[
          { value: "none", label: "Unassigned" },
          { value: "rig", label: "Rig" },
          { value: "department", label: "Department" },
        ]}
      />
      {kind !== "none" && (
        <>
          <Body>
            Allocated to:{" "}
            {value.department ||
              (selected
                ? rigOptionLabel(selected)
                : value.rig_id
                  ? "Selected rig"
                  : "Choose below")}
          </Body>
          <Field
            testID="storage-assignment-search"
            label={kind === "rig" ? "Find rig" : "Find department"}
            value={search}
            onChangeText={setSearch}
          />
          {options.isLoading ? (
            <Loading />
          ) : options.isError ? (
            <ErrorState message={options.error.message} onRetry={options.refetch} />
          ) : (
            choices
              .filter((choice) => choice.search.toLowerCase().includes(search.toLowerCase()))
              .slice(0, 8)
              .map((choice) => (
                <Button
                  key={choice.value}
                  testID={`storage-assign-${choice.value}`}
                  title={choice.label}
                  variant={
                    (kind === "rig" ? value.rig_id : value.department) === choice.value
                      ? "primary"
                      : "secondary"
                  }
                  onPress={() =>
                    onChange({
                      rig_id: kind === "rig" ? choice.value : null,
                      department: kind === "department" ? choice.value : null,
                    })
                  }
                />
              ))
          )}
        </>
      )}
    </>
  )
}
