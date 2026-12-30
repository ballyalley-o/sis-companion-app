import { useState } from "react"
import { Body, Button, ErrorState, Field, H3, Loading, Sheet } from "component/ui"
import { useApi } from "lib/hook"
import { suggestBin } from "lib/tool/bin-search"
import type { RequestLine } from "feature/request/model/draft"
import type { BinLocation, ProductRecord } from "feature/product/model/type"
export function ReturnBin({
  line,
  warehouse,
  lines,
  onChange,
}: {
  line: RequestLine
  warehouse: string
  lines: RequestLine[]
  onChange: (lines: RequestLine[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<BinLocation | null>(null)
  const bins = useApi<BinLocation[]>(
    open ? `/bins?warehouse_id=${encodeURIComponent(warehouse)}` : null,
  )
  const product = useApi<ProductRecord>(open ? `/products/${line.product_id}` : null)
  const duplicate =
    selected &&
    lines.some(
      (other) =>
        other !== line && other.product_id === line.product_id && other.bin_id === selected.id,
    )
  return (
    <>
      <Button
        testID={`return-bin-open-${line.sku}`}
        title="Change return bin (optional)"
        variant="ghost"
        onPress={() => {
          setSelected(null)
          setSearch("")
          setOpen(true)
        }}
      />
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <H3>Return destination · {line.sku}</H3>
        <Body>
          Current: {line.bin_code}. Keep this location or select another active bin in {warehouse}.
        </Body>
        <Field
          testID="return-bin-search"
          label="Find return bin"
          value={search}
          onChangeText={setSearch}
          placeholder="Bin code or nickname"
        />
        {bins.isLoading ? (
          <Loading />
        ) : bins.isError ? (
          <ErrorState message={bins.error.message} onRetry={bins.refetch} />
        ) : (
          suggestBin(bins.data || [], search)
            .slice(0, 12)
            .map((bin) => (
              <Button
                key={bin.id}
                testID={`return-bin-${bin.id}`}
                title={[bin.code, bin.name].filter(Boolean).join(" · ")}
                variant={selected?.id === bin.id ? "primary" : "secondary"}
                onPress={() => setSelected(bin)}
              />
            ))
        )}
        {!!duplicate && (
          <Body>
            This product and bin already have a line. Use that line or choose another bin.
          </Body>
        )}
        <Button
          testID="return-bin-save"
          title="Use return bin"
          disabled={!selected || Boolean(duplicate) || product.isLoading || product.isError}
          onPress={() => {
            if (!selected || duplicate) return
            const location = product.data?.locations.find((item) => item.bin_id === selected.id)
            onChange(
              lines.map((item) =>
                item === line
                  ? {
                      ...item,
                      bin_id: selected.id,
                      bin_code: selected.code,
                      avail: location?.qty || 0,
                      used_qty: location?.used_qty,
                      used_review: location?.used_review,
                    }
                  : item,
              ),
            )
            setOpen(false)
          }}
        />
        {product.isError && (
          <ErrorState message={product.error.message} onRetry={product.refetch} />
        )}
        <Button title="Keep current bin" variant="ghost" onPress={() => setOpen(false)} />
      </Sheet>
    </>
  )
}
