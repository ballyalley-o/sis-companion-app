import { RecordTable } from "feature/equipment/component/record-table"
import { useState } from "react"
import { View, useWindowDimensions } from "react-native"
import { randomUUID } from "expo-crypto"
import { useQueryClient } from "@tanstack/react-query"
import { api } from "lib/api"
import { Body, Button, Card, ChipRow, Field, H3, Label, Row, Sheet } from "component/ui"
import { draftTool, toolList, type ToolChoice, type ToolDraft } from "feature/rig/model/tool-list"

type Result = { all_saved: boolean; items: { index: number; status: string; error?: string }[] }
export function ToolListEditor({ rigId, tools }: { rigId: string; tools: ToolChoice[] }) {
  const desktop = useWindowDimensions().width >= 900
  const query = useQueryClient()
  const [visible, setVisible] = useState(false)
  const [rows, setRows] = useState<ToolDraft[]>([])
  const [source, setSource] = useState<ToolDraft["source"]>("existing")
  const [search, setSearch] = useState("")
  const [catalogueOpen, setCatalogueOpen] = useState(true)
  const [note, setNote] = useState("")
  const [review, setReview] = useState(false)
  const [reference, setReference] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const matches = tools.filter((tool) =>
    `${tool.name} ${tool.code} ${tool.category || ""} ${(tool.aliases || []).join(" ")}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  )
  const list = toolList(rows, tools, note)
  const patch = (id: string, value: Partial<ToolDraft>) =>
    setRows((rows) => rows.map((row) => (row.tool_id === id ? { ...row, ...value } : row)))
  const add = (items: ToolChoice[]) => {
    setRows((rows) => [
      ...rows,
      ...items
        .filter((tool) => !rows.some((row) => row.tool_id === tool.tool_id))
        .map((tool) => draftTool(tool, source)),
    ])
    setCatalogueOpen(false)
  }
  const reset = () => {
    setRows([])
    setCatalogueOpen(true)
    setNote("")
    setSearch("")
    setReview(false)
    setSubmitted(false)
    setResult(null)
    setError("")
    setReference(randomUUID())
  }
  const close = () => {
    if (busy) return
    if (result?.all_saved) reset()
    setVisible(false)
  }
  const save = async () => {
    if (busy || (!submitted && !list.valid)) return
    setSubmitted(true)
    setBusy(true)
    setError("")
    try {
      const response = await api<Result>(`/rig-accounts/${rigId}/tools/batch`, {
        method: "POST",
        body: { items: list.items, client_ref: reference, confirm: true },
      })
      setResult(response)
      await query.invalidateQueries()
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not confirm this list. Retry the same list.",
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button
        compact testID="rig-tool-list-open"
        title={rows.length ? `Resume tool list (${rows.length})` : "Add multiple items"}
        icon="playlist-plus"
        variant="secondary"
        onPress={() => {
          if (!reference) setReference(randomUUID())
          setVisible(true)
        }}
      />
      <Sheet
        visible={visible}
        onClose={close}
        header={
          <Row style={{ justifyContent: "space-between" }}>
            <H3>{review ? "Review tool list" : "Add tool list"}</H3>
            <Button title="Close" variant="ghost" disabled={busy} onPress={close} />
          </Row>
        }
      >
        <View style={{ gap: 12 }}>
          {!review ? (
            <>
              {!catalogueOpen && (
                <Button
                  title="Add more catalogue items"
                  variant="ghost"
                  onPress={() => setCatalogueOpen(true)}
                />
              )}
              {catalogueOpen && (
                <>
                  <Label>Source for new rows</Label>
                  <ChipRow
                    testIDPrefix="tool-list-source"
                    value={source}
                    onChange={(value) => setSource(value as ToolDraft["source"])}
                    options={[
                      { value: "existing", label: "Already with rig" },
                      { value: "warehouse", label: "From warehouse" },
                    ]}
                  />
                  <Body>
                    Already with rig records additional, unrecorded quantities without deducting
                    warehouse tools. From warehouse transfers quantities to this rig.
                  </Body>
                  <Field
                    testID="tool-list-search"
                    label="Find catalogue item"
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Name, code or category"
                  />
                  <Row style={{ flexWrap: "wrap" }}>
                    <Button
                      testID="tool-list-add-all"
                      compact={desktop}
                      title={`Add all matching (${matches.length})`}
                      variant="secondary"
                      disabled={
                        !matches.length ||
                        new Set([
                          ...rows.map((row) => row.tool_id),
                          ...matches.map((tool) => tool.tool_id),
                        ]).size > 200
                      }
                      onPress={() => add(matches)}
                    />
                    <Label>{rows.length} selected · maximum 200</Label>
                  </Row>
                  {matches.slice(0, 15).map((tool) => (
                    <Button
                      key={tool.tool_id}
                      compact={desktop}
                      testID={`tool-list-select-${tool.tool_id}`}
                      title={`${tool.name} · ${tool.code} · Already with rig: ${tool.rig_quantity} ${tool.unit}`}
                      variant="ghost"
                      disabled={
                        rows.length >= 200 || rows.some((row) => row.tool_id === tool.tool_id)
                      }
                      onPress={() => add([tool])}
                    />
                  ))}
                  {matches.length > 15 && (
                    <Body>
                      Showing 15 matches. Search to narrow the catalogue; Add all matching includes
                      every match.
                    </Body>
                  )}
                  {!matches.length && <Body>No matching catalogue item.</Body>}
                </>
              )}
              <Field
                testID="tool-list-note"
                label="Reason / condition note for list"
                value={note}
                onChangeText={setNote}
                maxLength={500}
              />
            </>
          ) : (
            <Body>
              {submitted
                ? "Saved rows are already applied. Retry uses the same references and will not add them again."
                : "Check every quantity, source and note before confirming. No movement has been saved yet."}
            </Body>
          )}
          {!review && !!rows.length && (
            <Button
              compact={desktop}
              title="Remove rows without quantity"
              variant="ghost"
              onPress={() => setRows((rows) => rows.filter((row) => row.quantity.trim() !== ""))}
            />
          )}
          {desktop && !!rows.length && (
            <RecordTable<ToolDraft>
              label={review ? "Review rig tool movements" : "Edit rig tool list"}
              rows={rows}
              rowKey={(row) => row.tool_id}
              maxHeight={500}
              columns={[
                {
                  label: "Tool / code",
                  width: 250,
                  render: (row) => {
                    const tool = tools.find((tool) => tool.tool_id === row.tool_id)
                    return (
                      <View>
                        <Body style={{ fontSize: 13, fontWeight: "700" }}>
                          {tool?.name || row.tool_id}
                        </Body>
                        <Body style={{ fontSize: 11 }}>
                          {tool?.code}
                          {!submitted && ` · With rig: ${tool?.rig_quantity || 0} · After adding: ${(tool?.rig_quantity || 0) + Number(row.quantity || 0)} ${tool?.unit || ""}`}
                          {!review && list.errors[row.tool_id]
                            ? ` · ${list.errors[row.tool_id]}`
                            : ""}
                        </Body>
                      </View>
                    )
                  },
                },
                {
                  label: "Quantity",
                  width: 110,
                  render: (row) =>
                    review ? (
                      <Body>
                        {row.quantity} {tools.find((tool) => tool.tool_id === row.tool_id)?.unit}
                      </Body>
                    ) : (
                      <View>
                        <Field
                          testID={`tool-list-quantity-${row.tool_id}`}
                          value={row.quantity}
                          onChangeText={(quantity) => patch(row.tool_id, { quantity })}
                          keyboardType="decimal-pad"
                          style={{ minHeight: 34, fontSize: 13 }}
                        />
                        <Label>{tools.find((tool) => tool.tool_id === row.tool_id)?.unit}</Label>
                      </View>
                    ),
                },
                {
                  label: "Source",
                  width: 260,
                  render: (row) => {
                    const tool = tools.find((tool) => tool.tool_id === row.tool_id)
                    return row.source === "existing" ? (
                      <Body style={{ fontSize: 12 }}>Already with rig</Body>
                    ) : review ? (
                      <Body style={{ fontSize: 12 }}>
                        {tool?.locations.find((bin) => bin.bin_id === row.bin_id)?.bin_code ||
                          row.bin_id}
                      </Body>
                    ) : (
                      <ChipRow
                        testIDPrefix={`tool-list-bin-${row.tool_id}`}
                        value={row.bin_id}
                        onChange={(bin_id) => patch(row.tool_id, { bin_id })}
                        options={(tool?.locations || [])
                          .filter((bin) => bin.active && bin.available_quantity > 0)
                          .map((bin) => ({
                            value: bin.bin_id,
                            label: `${bin.bin_code} · ${bin.available_quantity} ${tool?.unit}`,
                          }))}
                      />
                    )
                  },
                },
                {
                  label: "Reason / condition",
                  width: 240,
                  render: (row) =>
                    review ? (
                      <Body style={{ fontSize: 12 }}>{row.note || note}</Body>
                    ) : (
                      <Field
                        testID={`tool-list-row-note-${row.tool_id}`}
                        value={row.note}
                        placeholder="Use list note"
                        onChangeText={(note) => patch(row.tool_id, { note })}
                        maxLength={500}
                        style={{ minHeight: 34, fontSize: 13 }}
                      />
                    ),
                },
                {
                  label: review ? "Result" : "Action",
                  width: 160,
                  render: (row) => {
                    const outcome = result?.items.find((item) => item.index === rows.indexOf(row))
                    return review ? (
                      <Body style={{ fontSize: 12 }}>
                        {outcome
                          ? outcome.status === "saved"
                            ? "Saved"
                            : `Not saved: ${outcome.error}`
                          : "Not submitted"}
                      </Body>
                    ) : (
                      <Button
                        compact
                        title="Remove"
                        variant="ghost"
                        testID={`tool-list-remove-${row.tool_id}`}
                        onPress={() =>
                          setRows((rows) => rows.filter((item) => item.tool_id !== row.tool_id))
                        }
                      />
                    )
                  },
                },
              ]}
            />
          )}
          {!desktop &&
            rows.map((row, index) => {
              const tool = tools.find((tool) => tool.tool_id === row.tool_id)
              const outcome = result?.items.find((item) => item.index === index)
              return (
                <Card key={row.tool_id} style={{ padding: 10, gap: 6 }}>
                  <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                    <Body style={{ fontSize: 13, fontWeight: "700" }}>
                      {index + 1}. {tool?.name || row.tool_id} · {tool?.code}
                    </Body>
                    {!review && (
                      <Button
                        compact
                        title="Remove"
                        variant="ghost"
                        testID={`tool-list-remove-${row.tool_id}`}
                        onPress={() =>
                          setRows((rows) => rows.filter((item) => item.tool_id !== row.tool_id))
                        }
                      />
                    )}
                  </Row>
                  {!submitted && <Body style={{ fontSize: 11 }}>With rig: {tool?.rig_quantity || 0} · After adding: {(tool?.rig_quantity || 0) + Number(row.quantity || 0)} {tool?.unit}</Body>}
                  {review ? (
                    <Body>
                      {row.quantity} {tool?.unit} ·{" "}
                      {row.source === "existing"
                        ? "Already with rig"
                        : tool?.locations.find((bin) => bin.bin_id === row.bin_id)?.bin_code ||
                          "Warehouse"}{" "}
                      · {row.note || note}
                    </Body>
                  ) : (
                    <>
                      <Row style={{ flexWrap: "wrap", alignItems: "flex-start" }}>
                        <View style={{ flex: 1, minWidth: 120 }}>
                          <Field
                            testID={`tool-list-quantity-${row.tool_id}`}
                            label={`Quantity (${tool?.unit || "ea"})`}
                            value={row.quantity}
                            onChangeText={(quantity) => patch(row.tool_id, { quantity })}
                            keyboardType="decimal-pad"
                          />
                        </View>
                        <View style={{ flex: 2, minWidth: 160 }}>
                          <Field
                            testID={`tool-list-row-note-${row.tool_id}`}
                            label="Row note (optional override)"
                            value={row.note}
                            onChangeText={(note) => patch(row.tool_id, { note })}
                            maxLength={500}
                          />
                        </View>
                      </Row>
                      <Label>
                        {row.source === "existing"
                          ? "Already with rig · warehouse unchanged"
                          : "From warehouse · select source bin"}
                      </Label>
                      {row.source === "warehouse" && (
                        <ChipRow
                          testIDPrefix={`tool-list-bin-${row.tool_id}`}
                          value={row.bin_id}
                          onChange={(bin_id) => patch(row.tool_id, { bin_id })}
                          options={(tool?.locations || [])
                            .filter((bin) => bin.active && bin.available_quantity > 0)
                            .map((bin) => ({
                              value: bin.bin_id,
                              label: `${bin.bin_code} · ${bin.available_quantity} ${tool?.unit}`,
                            }))}
                        />
                      )}
                      {!!list.errors[row.tool_id] && (
                        <Body style={{ fontSize: 12 }}>{list.errors[row.tool_id]}</Body>
                      )}
                    </>
                  )}
                  {outcome && (
                    <Body>
                      {outcome.status === "saved" ? "Saved" : `Not saved: ${outcome.error}`}
                    </Body>
                  )}
                </Card>
              )
            })}
          {!!rows.length && (
            <Label>
              {rows.length} rows ·{" "}
              {Object.entries(list.totals)
                .map(([unit, quantity]) => `${quantity} ${unit}`)
                .join(" · ")}
            </Label>
          )}
          {!!error && (
            <Body>
              {error} No final result received; retry this same list to confirm which rows saved.
            </Body>
          )}
          {!review ? (
            <Button
              testID="tool-list-review"
              title="Review movements"
              disabled={!list.valid}
              onPress={() => setReview(true)}
            />
          ) : result?.all_saved ? (
            <Button testID="tool-list-done" title="Done" onPress={close} />
          ) : (
            <>
              <Button
                testID="tool-list-confirm"
                title={submitted ? "Retry unsaved movements" : "Confirm movements"}
                loading={busy}
                onPress={save}
              />
              {!submitted && (
                <Button title="Edit list" variant="ghost" onPress={() => setReview(false)} />
              )}
              {submitted && result && (
                <Body>
                  Resolve the reported catalogue/bin or stock issues, then retry this same list.
                  Saved rows remain unchanged.
                </Body>
              )}
            </>
          )}
        </View>
      </Sheet>
    </>
  )
}
