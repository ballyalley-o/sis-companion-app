import { Platform } from "react-native"

export type LabelPrinter = { name: string; url: string }
export type LabelPrintJob = { print: (html: string) => Promise<void>; close: () => void }

export function createLabelPrintJob(printerUrl?: string): LabelPrintJob {
  return {
    async print(html) {
      const Print = await import("expo-print")
      await Print.printAsync({
        html,
        width: html.includes('content="shipping"') ? 283 : html.includes('name="label-layout" content="a4"') ? 595 : 283,
        height: html.includes('content="shipping"') ? Number(html.match(/data-height="([0-9.]+)"/)?.[1] || 150) * 72 / 25.4 : html.includes('name="label-layout" content="a4"') ? 842 : 85,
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
