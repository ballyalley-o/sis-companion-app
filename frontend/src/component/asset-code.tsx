import { GeneratedCodeField } from "component/generated-code-field"
import { Body, Button, Card, ChipRow, Field, H3, Label, useToast } from "component/ui"
import { toolSequence } from "feature/tool/model/code-sequence"
import { api } from "lib/api"
import { useApi } from "lib/hook"
import { useState } from "react"
import { View } from "react-native"
import { useAuth } from "state/auth"

type Group = Record<string, string>
type Dictionary = { equipment: Group; tool: Group; attribute: Record<string, Group> }
const path = "/asset-dictionary"
const choices = (group: Group = {}) =>
  Object.entries(group).map(([value, name]) => ({ value, label: value + " · " + name }))
type Props = {
  name: string
  family?: string
  category?: string
  identifier?: string
  legion?: string
  value: string
  onChangeText: (code: string) => void
}

export function AssetCode({
  name,
  family,
  category = "",
  identifier = "",
  legion = "",
  value,
  onChangeText,
}: Props) {
  const { user } = useAuth()
  const [manage, setManage] = useState(false)
  const [search, setSearch] = useState("")
  const { data, error } = useApi<Dictionary>(path)
  const prefix = toolSequence.find((entry) => entry.value === family)?.prefix || "EQ-"
  const segments = value.startsWith(prefix) ? value.slice(prefix.length).split("-") : []
  const parts = segments.slice(0, -1)
  const [type, ...attributes] = parts
  const kind = family ? "tool" : "equipment"
  const types = choices(data?.[kind]).filter((o) =>
    o.label.toLowerCase().includes(search.trim().toLowerCase())
  )
  const stem = parts.join("-")
  const options = choices(data?.attribute?.[type])
  const change = (next: string[]) => {
    onChangeText(next.length ? prefix + next.join("-") + "-" : "")
  }
  const params = [name, category, identifier, legion.trim().toUpperCase(), stem].map(
    encodeURIComponent
  )
  const url = family
    ? "/tool-code/generate?family=" + family + "&stem=" + params[4] + "&name=" + params[0]
    : "/equipment-code/generate?name=" +
      params[0] +
      "&category=" +
      params[1] +
      "&identifier=" +
      params[2] +
      "&legion=" +
      params[3] +
      "&stem=" +
      params[4]
  return (
    <View style={{ gap: 6, minWidth: 0 }}>
      {!legion && (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <View style={{ flex: 1, minWidth: 140 }}>
              <Field
                label={family ? "Find tool ID type" : "Find equipment ID type"}
                value={search}
                onChangeText={setSearch}
                placeholder="Type name or abbreviation"
              />
            </View>
            {user?.role === "admin" && (
              <Button
                compact
                variant="secondary"
                title={manage ? "Close" : "Add ID type"}
                onPress={() => setManage(!manage)}
              />
            )}
          </View>
          {manage && user?.role === "admin" && (
            <AssetSetting
              initialKind={kind}
              examplePrefix={prefix}
              onAdded={(key) => {
                setSearch("")
                setManage(false)
                change([key])
              }}
            />
          )}
          {data && !types.length && (
            <Body>
              No matching ID type.{" "}
              {user?.role === "admin"
                ? "Use Add ID type to register one."
                : "Ask an administrator to add it."}
            </Body>
          )}
          {!!type && (
            <Label>
              Selected · {type} · {data?.[kind]?.[type] || "Unknown type"}
            </Label>
          )}
          <ChipRow
            inset={0}
            testIDPrefix="asset-type"
            options={[{ label: "From name", value: "" }, ...types]}
            value={type || ""}
            onChange={(key) => change(key ? [key] : [])}
          />
          {!!options.length && (
            <>
              <Label>Attributes · select up to two in order</Label>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                {options.map(({ value: key, label }) => {
                  const active = attributes.includes(key)
                  return (
                    <Button
                      compact
                      key={key}
                      title={active ? attributes.indexOf(key) + 1 + ". " + label : label}
                      variant={active ? "primary" : "secondary"}
                      disabled={
                        !active &&
                        (attributes.length >= 2 ||
                          prefix.length + stem.length + key.length + 5 > 24)
                      }
                      onPress={() =>
                        change(
                          active ? [type, ...attributes.filter((p) => p !== key)] : [...parts, key]
                        )
                      }
                    />
                  )
                })}
              </View>
            </>
          )}
        </>
      )}
      {!!error && <Body>Could not load the identification dictionary.</Body>}
      <GeneratedCodeField
        testID={family ? "tool-create-code" : "equipment-create-code"}
        label={family ? "Tool code" : "Kit ID"}
        value={value}
        maxLength={24}
        autoCapitalize="characters"
        onChangeText={(v) => onChangeText(v.toUpperCase())}
        generateLabel={family ? "Generate tool code" : "Generate Kit ID"}
        generationKey={url}
        canGenerate={!!name.trim()}
        generateCode={async () => (await api<{ code: string }>(url)).code}
      />
      {stem && value.endsWith("-") && <Body>Generate a code to apply this selection.</Body>}
    </View>
  )
}

export function AssetSetting({
  initialKind = "equipment",
  examplePrefix,
  onAdded,
}: { initialKind?: string; examplePrefix?: string; onAdded?: (key: string) => void } = {}) {
  const { data, refetch } = useApi<Dictionary>(path)
  const [kind, setKind] = useState(initialKind)
  const [parent, setParent] = useState("")
  const [token, setToken] = useState("")
  const [label, setLabel] = useState("")
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const attribute = kind === "attribute"
  const valid = (attribute ? /^[A-Z0-9]{1,6}$/ : /^[A-Z]{3}$/).test(token)
  const existing = attribute
    ? data?.attribute?.[parent]?.[token]
    : data?.equipment?.[token] || data?.tool?.[token]
  async function add() {
    setBusy(true)
    try {
      await api(path, {
        method: "POST",
        body: { kind, parent: attribute ? parent : "", token, label: label.trim() },
      })
      setToken("")
      setLabel("")
      await refetch()
      onAdded?.(token)
      toast(onAdded ? "Type added. Generate the code before saving." : "Abbreviation added")
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not add abbreviation", "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <H3>{onAdded ? "New " + kind + " ID type" : "Identification dictionary"}</H3>
      <Body>
        Each combination has its own sequence from 001 to 999. Approved codes are permanent.
      </Body>
      {!onAdded && (
        <>
          <ChipRow
            testIDPrefix="dictionary"
            value={kind}
            onChange={(v) => {
              setKind(v)
              setToken("")
            }}
            options={[
              { value: "equipment", label: "Equipment" },
              { value: "tool", label: "Tool" },
              { value: "attribute", label: "Attribute" },
            ]}
          />
          {attribute && (
            <ChipRow
              testIDPrefix="parent"
              value={parent}
              onChange={setParent}
              options={choices({ ...data?.equipment, ...data?.tool })}
            />
          )}
          <Body>
            {choices(
              attribute ? data?.attribute?.[parent] : kind === "tool" ? data?.tool : data?.equipment
            )
              .map((o) => o.label)
              .join("   /   ")}
          </Body>
        </>
      )}
      <Field
        label={attribute ? "Attribute · up to six letters or digits" : "Type · three letters"}
        value={token}
        maxLength={attribute ? 6 : 3}
        onChangeText={(v) => setToken(v.toUpperCase())}
      />
      <Field label="Description" value={label} maxLength={60} onChangeText={setLabel} />
      {!!token && !valid && (
        <Body>{attribute ? "Use letters and digits only." : "Use exactly three letters."}</Body>
      )}
      {!!existing && (
        <Body>
          {token} already belongs to {existing}.
        </Body>
      )}
      {valid && !attribute && !existing && (
        <Body>
          Example · {examplePrefix || (kind === "equipment" ? "EQ-" : "PK-GEN-")}
          {token}-001
        </Body>
      )}
      <Button
        title={onAdded ? "Add and select type" : "Add abbreviation"}
        loading={busy}
        disabled={busy || !valid || !!existing || !label.trim() || (attribute && !parent)}
        onPress={add}
      />
    </Card>
  )
}
