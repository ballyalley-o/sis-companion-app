export const helpTopic = (pathname: string) => {
    const path = pathname.replace(/\/\(tab\)/g, "").replace(/\/$/, "") || "/"
    if (/^\/(warehouse-map|warehouse-layout|bins|bin|scan)(\/|$)/.test(path)) return "warehouse-map"
    if (/^\/equipment(\/|$)/.test(path) || path === "/export") return "equipment"
    if (/^\/(order|orders)(\/|$)/.test(path)) return "order"
    if (path === "/tool") return "tool"
    if (path === "/rig-usage") return "rig-usage"
    if (path === "/request/new") return "stock-request"
    if (/^\/(requests|request)(\/|$)/.test(path)) return "approval"
    if (/^\/(stock|stock-edit|product|history|counts|kits|kit)(\/|$)/.test(path)) return "stock-setup"
    if (/^\/(purchase-order|reorders|zoho)(\/|$)/.test(path)) return "purchasing"
    if (path === "/receive") return "receiving"
    if (/^\/trips(\/|$)/.test(path)) return "calendar"
    if (path === "/users") return "role"
    if (path === "/inventory-enquiry") return "stock-setup"
    if (path === "/login" || path === "/request-access") return "access"
    if (/^\/(account|rig-account|setting|notifications)(\/|$)/.test(path)) return "workspace"
    return "start"
}

export function helpUrl(base: string | undefined, topic: string) {
    if (!base || !/^[a-z-]+$/.test(topic)) return null
    try {
        const url = new URL(base)
        if (url.username || url.password) return null
        if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname) && url.port === "8090")) return null
        // Configuration accepts the origin or a guide URL such as /start/.
        return new URL(`/${topic}/`, url.origin).href
    } catch { return null }
}
