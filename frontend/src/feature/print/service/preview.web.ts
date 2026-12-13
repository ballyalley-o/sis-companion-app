/** Shared browser-preview navigation; printing must never strand a Home Screen user. */
export function printReturnLink(
  preview: Window,
  label: string,
  source: Window,
  returnUrl = source.location.href,
) {
  const link = preview.document.createElement("a")
  link.textContent = label
  link.href = returnUrl
  link.onclick = (event) => {
    event.preventDefault()
    try {
      if (!source.closed && source.location.href === returnUrl) {
        source.focus()
        preview.close()
      }
    } catch {
      // A source tab can close or move to another origin while the preview is open.
    }
    if (!preview.closed) preview.location.replace(returnUrl)
  }
  return link
}

export function isIosBrowser(device: Pick<Navigator, "userAgent" | "platform" | "maxTouchPoints">) {
  return (
    /iPad|iPhone|iPod/.test(device.userAgent) ||
    (device.platform === "MacIntel" && device.maxTouchPoints > 1)
  )
}
