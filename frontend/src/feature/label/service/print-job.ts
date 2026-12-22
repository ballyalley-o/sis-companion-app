import { Platform } from "react-native"

export type LabelPrinter = { name: string; url: string }
export type LabelPrintJob = { print: (html: string) => Promise<void>; close: () => void }

export function createLabelPrintJob(printerUrl?: string): LabelPrintJob {
  return {
    async print(html) {
      const Print = await import("expo-print")
      await Print.printAsync({
        html,
        width: html.includes('name="label-layout" content="a4"') ? 595 : 283,
        height: html.includes('name="label-layout" content="a4"') ? 842 : 85,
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
