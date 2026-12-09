/** Keep carrier identifiers as text so leading zeros and punctuation survive scanning. */
export function consignmentValue(raw: string) {
  const value = raw.trim()
  if (!value) throw new Error("Enter or scan a consignment number")
  if (value.length > 160)
    throw new Error("The scanned code is too long. Enter just the consignment number")
  if (/[\u0000-\u001f\u007f]/.test(value))
    throw new Error("The scanned code contains multiple fields. Enter just the consignment number")
  return value
}
