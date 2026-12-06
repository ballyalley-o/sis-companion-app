/** Keep the web shell aligned with Safari's visible area, including keyboard changes. */
export function bindWebViewport(target: Window, document: Document) {
    const viewport = target.visualViewport
    const update = () => {
        // Pinch zoom should magnify the page rather than resize its layout.
        const height = viewport && Math.abs(viewport.scale - 1) < 0.01 ? viewport.height : target.innerHeight
        if (height > 0) document.documentElement.style.setProperty("--sis-viewport-height", `${height}px`)
    }
    update()
    target.addEventListener("resize", update)
    target.addEventListener("pageshow", update)
    viewport?.addEventListener("resize", update)
    return () => {
        target.removeEventListener("resize", update)
        target.removeEventListener("pageshow", update)
        viewport?.removeEventListener("resize", update)
        document.documentElement.style.removeProperty("--sis-viewport-height")
    }
}
