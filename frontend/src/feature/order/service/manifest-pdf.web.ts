import { packageDimensionLabel } from "feature/order/model/package-dimension"
import type { Order } from "lib/type/order"
import { manifestNotice, manifestTitle } from "feature/order/model/manifest"
import { MANIFEST_LAYOUT } from "feature/order/model/manifest-layout"

/** Measure compact content, then scale the complete manifest onto one A4 sheet. */
export async function manifestPdf(order: Order): Promise<Blob> {
  const { jsPDF } = await import("jspdf")
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" })
  const { width, margin } = MANIFEST_LAYOUT
  const text = (value: unknown) =>
    String(value ?? "")
      .replace(/[–—]/g, "-")
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
  const render = (measure: boolean, scale = 1) => {
    let y = 3,
      size = 8
    const font = (value = 8, bold = false) => {
      size = value
      pdf.setFont("helvetica", bold ? "bold" : "normal")
      pdf.setFontSize(value)
      pdf.setTextColor("#202830")
    }
    const lines = (value: unknown, space: number): string[] =>
      pdf.splitTextToSize(text(value), space)
    const write = (value: string | string[], x: number, at: number, right = false) => {
      if (measure) return
      pdf.setFontSize(size * scale)
      pdf.text(value, margin + x * scale, margin + at * scale, {
        align: right ? "right" : "left",
        lineHeightFactor: 1.12,
      })
      pdf.setFontSize(size)
    }
    const rect = (x: number, at: number, w: number, h: number, fill = false) => {
      if (measure) return
      pdf.setDrawColor("#9da9b5")
      pdf.setLineWidth(0.15 * scale)
      pdf.setFillColor("#e5edf7")
      pdf.rect(margin + x * scale, margin + at * scale, w * scale, h * scale, fill ? "FD" : "S")
    }
    const heading = (value: string) => {
      y += 2
      font(8, true)
      write(value.toUpperCase(), 0, y)
      y += 3.5
    }
    const fields = (entries: [string, unknown][], count = 4) => {
      const cell = width / count
      for (let index = 0; index < entries.length; index += count) {
        font(8)
        const row = entries.slice(index, index + count).map(([label, value]) => ({
          label,
          content: lines(
            value === undefined || value === null || value === "" ? "____________" : value,
            cell - 4,
          ),
        }))
        const height = 4.5 + Math.max(...row.map((field) => field.content.length)) * 3.15
        row.forEach((field, column) => {
          font(6.5, true)
          write(field.label.toUpperCase(), column * cell, y)
          font(8)
          write(field.content, column * cell, y + 3.5)
        })
        y += height
      }
    }
    font(9, true)
    write("SITE INVESTIGATION SUPPLY", 0, y)
    font(13, true)
    write(text(manifestTitle(order)), width, y, true)
    y += 5
    font(7.5, true)
    write(
      `Manifest ${text(order.manifest_id || "PENDING")} | ${text(order.warehouse_id)} | ${text(manifestNotice(order))}`,
      0,
      y,
    )
    y += 5
    fields([
      ["Order no.", order.order_number],
      ["Printed date", new Date().toLocaleDateString("en-AU")],
      [
        order.dispatch_type === "collection" ? "Collection date" : "Dispatch / delivery date",
        order.dispatch_date,
      ],
      ["Pickup from", order.pickup_address || `${order.warehouse_id} warehouse`],
    ])
    heading(order.dispatch_type === "freight" ? "Pickup & delivery details" : "Customer details")
    const detail: [string, unknown][] = [
      ["Customer / company", order.customer_name],
      ["Representative", order.representative_name],
      ["Contact number", order.contact_number],
      ["Vehicle registration", order.vehicle_registration],
    ]
    if (order.rig_number) detail.push(["Rig no.", order.rig_number])
    if (order.dispatch_type !== "collection")
      detail.push(["Delivery address", order.delivery_address])
    if (order.dispatch_type === "freight")
      detail.push(["Carrier", order.freight_handler], ["Connote no.", order.connote_number])
    fields(detail)
    heading("Goods / consignment details")
    const freight = order.dispatch_type === "freight"
    const columns = freight
      ? [
          { label: "Consignment ID", weight: 22 },
          { label: "Service", weight: 18 },
          { label: "Item / product description", weight: 72 },
          { label: "SKU", weight: 27 },
          { label: "Ordered qty", weight: 21 },
          { label: "Allocated qty", weight: 21 },
          { label: "Weight (kg)", weight: 22 },
          { label: "Volume (m3)", weight: 22 },
          { label: "DG", weight: 12 },
        ]
      : [
          { label: "Item / product description", weight: 100 },
          { label: "SKU", weight: 45 },
          { label: "Ordered qty", weight: 27 },
          { label: "Allocated qty", weight: 27 },
          { label: "Weight (kg)", weight: 32 },
          { label: "DG", weight: 12 },
        ]
    const total = columns.reduce((sum, col) => sum + col.weight, 0)
    const widths = columns.map((col) => (col.weight * width) / total)
    const row = (values: unknown[], header = false) => {
      font(header ? 6.5 : 8, header)
      const wrapped = values.map((value, index) => lines(value, widths[index] - 3))
      const height = Math.max(
        4.7,
        1.8 + Math.max(...wrapped.map((value) => value.length)) * (header ? 2.6 : 3.15),
      )
      let x = 0
      values.forEach((_, index) => {
        rect(x, y - 1, widths[index], height, header)
        write(wrapped[index], x + 1.5, y + 2)
        x += widths[index]
      })
      y += height
    }
    row(
      columns.map((col) => col.label),
      true,
    )
    const cancelled = ["cancelled", "aborted"].includes(order.status)
    order.items.forEach((item) =>
      row([
        ...(freight ? ["", ""] : []),
        `${item.name}${item.needs_po && !cancelled ? `\nNEEDS PO: ${item.short_qty ?? item.remaining_qty ?? item.qty}` : ""}`,
        item.sku,
        item.qty,
        item.allocated_qty || 0,
        "",
        ...(freight ? [""] : []),
        "",
      ]),
    )
    row([
      ...(freight ? ["", ""] : []),
      "TOTAL",
      "",
      order.items.reduce((n, item) => n + item.qty, 0),
      order.items.reduce((n, item) => n + (item.allocated_qty || 0), 0),
      "",
      ...(freight ? [""] : []),
      "",
    ])
    heading("Packing summary")
    font(8)
    const packing = lines(
      `Pallets: ${order.pallet_count}   |   Stillages: ${order.stillage_count}   |   Boxes/cartons: ${order.box_count || 0}   |   Other: ${order.other_package_description || "None"} (${order.other_package_count || 0})   |   Total packages: ${order.pallet_count + order.stillage_count + (order.box_count || 0) + (order.other_package_count || 0)}`,
      width,
    )
    write(packing, 0, y)
    y += packing.length * 3.15 + 2
    if (order.package_dimensions?.length) {
      heading("Package dimensions (L x W x H)")
      font(8)
      for (const row of order.package_dimensions) {
        const text = lines(packageDimensionLabel(row), width)
        write(text, 0, y)
        y += text.length * 3.15
      }
      y += 2
    }
    heading("Remarks / discrepancies")
    font(8)
    const notes = lines(
      order.notes ||
        "________________________________________________________________________________",
      width,
    )
    write(notes, 0, y)
    y += notes.length * 3.15 + 2
    heading(
      order.dispatch_type === "collection"
        ? "Collection confirmation"
        : freight
          ? "Carrier collection confirmation"
          : "Delivery confirmation",
    )
    font(7)
    const acknowledgement = lines(
      order.dispatch_type === "collection"
        ? "I acknowledge collection of the goods listed above on behalf of the customer."
        : freight
          ? "The carrier acknowledges collection for delivery to the destination shown above."
          : "I acknowledge receipt of the goods listed above, subject to the remarks recorded.",
      width,
    )
    write(acknowledgement, 0, y)
    y += acknowledgement.length * 2.8 + 2
    const signatures = [
      order.dispatch_type === "delivery" ? "DELIVERED BY - SIS" : "RELEASED BY - SIS",
      order.dispatch_type === "collection"
        ? "COLLECTED BY - CUSTOMER / REPRESENTATIVE"
        : freight
          ? "COLLECTED BY - CARRIER / DRIVER"
          : "RECEIVED BY - CUSTOMER / REPRESENTATIVE",
    ]
    signatures.forEach((label, index) => {
      const x = index * (width / 2)
      rect(x, y, width / 2 - 3, 19)
      font(6.5, true)
      write(label, x + 2, y + 3)
      font(8)
      write("Name: _________________________________", x + 2, y + 8)
      write("Signature: __________________  Date: ______________", x + 2, y + 15)
    })
    return y + 20
  }
  const height = render(true)
  const scale = Math.min(1, 187 / height)
  render(false, scale)
  pdf.setFont("helvetica", "normal")
  pdf.setFontSize(6.5)
  pdf.text(
    `Manifest ${text(order.manifest_id || "PENDING")} | ${text(manifestNotice(order))} | Printing does not change stock`,
    margin,
    203,
  )
  pdf.text("Page 1 / 1", margin + width, 203, { align: "right" })
  return pdf.output("blob")
}
