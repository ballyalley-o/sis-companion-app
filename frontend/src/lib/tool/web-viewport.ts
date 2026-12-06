/** Keep the web shell inside Safari's visible area while its keyboard pans/resizes it. */
export function bindWebViewport(target: Window, document: Document) {
  const viewport = target.visualViewport
  let frame: number | undefined
  const update = () => {
    const unzoomed = viewport && Math.abs(viewport.scale - 1) < 0.01
    const height   = unzoomed ? viewport.height : target.innerHeight
    const top      = unzoomed ? Math.max(0, viewport.offsetTop || 0) : 0
    if (height > 0) {
      document.documentElement.style.setProperty("--sis-viewport-height", `${height}px`)
      document.documentElement.style.setProperty("--sis-viewport-top", `${top}px`)
    }
    if (frame !== undefined) target.cancelAnimationFrame(frame)
    frame = undefined
    if (!unzoomed) return
    if (target.requestAnimationFrame) {
      frame = target.requestAnimationFrame(() => {
        frame = undefined
        revealFocusedInput(target, document)
      })
    } else revealFocusedInput(target, document)
  }
  update()
  target.addEventListener("resize", update)
  target.addEventListener("pageshow", update)
  target.addEventListener("focusin", update)
  viewport?.addEventListener("resize", update)
  viewport?.addEventListener("scroll", update)
  return () => {
    target.removeEventListener("resize", update)
    target.removeEventListener("pageshow", update)
    target.removeEventListener("focusin", update)
    viewport?.removeEventListener("resize", update)
    viewport?.removeEventListener("scroll", update)
    if (frame !== undefined) target.cancelAnimationFrame(frame)
    document.documentElement.style.removeProperty("--sis-viewport-height")
    document.documentElement.style.removeProperty("--sis-viewport-top")
  }
}

/** Scroll the form itself, rather than asking Safari to pan the whole document again. */
export function revealFocusedInput(target: Window, document: Document) {
  const input = document.activeElement
  const viewport = target.visualViewport
  if (!input?.matches("input, textarea, [contenteditable='true']") || !viewport) return
  for (
    let parent = input.parentElement;
    parent && parent !== document.body;
    parent = parent.parentElement
  ) {
    if (
      !/auto|scroll/.test(target.getComputedStyle(parent).overflowY) ||
      parent.scrollHeight <= parent.clientHeight
    )
      continue
    const field                                     = input.getBoundingClientRect()
    const container                                 = parent.getBoundingClientRect()
    const top                                       = Math.max(container.top, viewport.offsetTop) + 12
    const bottom                                    = Math.min(container.bottom, viewport.offsetTop + viewport.height) - 12
    if    (field.bottom > bottom) parent.scrollTop += field.bottom - bottom
    else  if (field.top < top) parent.scrollTop    -= top - field.top
    break
  }
}
