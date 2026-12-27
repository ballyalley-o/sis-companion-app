import * as Print from "expo-print"

export async function printEnquiry(html: string) {
  await Print.printAsync({
    html,
    orientation: Print.Orientation.landscape,
    width: 842,
    height: 595,
  })
}
