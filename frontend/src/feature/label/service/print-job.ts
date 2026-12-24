import { Platform } from "react-native"

export type LabelPrinter = { name: string; url: string }
export type LabelPrintJob = { print: (html: string) => Promise<void>; close: () => void }

export function createLabelPrintJob(printerUrl?: string): LabelPrintJob {
  return {
    async print(html) {
      const Print = await import("expo-print")
      const asset = html.includes('name="asset-label"')
      const assetWidth = (Number(html.match(/data-width="([0-9.]+)"/)?.[1] || 38) * 72) / 25.4
      const assetHeight = (Number(html.match(/data-height="([0-9.]+)"/)?.[1] || 19) * 72) / 25.4
      await Print.printAsync({
        html,
        width: asset
          ? assetWidth
          : html.includes('content="shipping"')
            ? 283
            : html.includes('name="label-layout" content="a4"')
              ? 595
              : 283,
        height: asset
          ? assetHeight
          : html.includes('content="shipping"')
            ? (Number(html.match(/data-height="([0-9.]+)"/)?.[1] || 150) * 72) / 25.4
            : html.includes('name="label-layout" content="a4"')
              ? 842
              : 85,
        ...(Platform.OS === "ios" && printerUrl ? { printerUrl } : {}),
      })
    },
    close() {},
  }
}

export async function selectLabelPrinter(): Promise<LabelPrinter> {
  const Print = await import("expo-print")
  return Print.selectPrinterAsync()
}
