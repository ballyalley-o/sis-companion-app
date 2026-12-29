import { reasonAccount, rememberReason } from "lib/reason-suggestion"
import { GLOBAL } from 'config/global.config'
import { Platform } from "react-native"
import { storage } from "util/storage"

// Web previews use same-origin /api when no separate backend URL is configured.
const backendOrigin = GLOBAL.BACKEND_URL?.replace(/\/+$/, "")
export const BASE = `${backendOrigin || ""}/api`
export const publicJoinUrl = backendOrigin ? `${backendOrigin}/join` : null

export const TOKEN_KEY = "drillstock_token"

let token = ""
let onUnauthorized: (() => void) | null = null

export async function loadToken() {
    token = (await storage.secureGet<string>(TOKEN_KEY, "")) || ""
    return token
}
export async function setToken(t: string) {
    token = t
    if (t) await storage.secureSet(TOKEN_KEY, t)
    else await storage.secureRemove(TOKEN_KEY)
}
export function setUnauthorizedHandler(fn: () => void) {
    onUnauthorized = fn
}

function errMessage(data: any, status: number) {
    const d = data?.detail
    if (Array.isArray(d)) return d.map((x) => x.msg).join(", ")
    return (d && typeof d === "object" ? d.message : d) || `Request failed (${status})`
}

export async function api<T = any>(path: string, opts: { method?: string; body?: any } = {}): Promise<T> {
    const reasonOwner = reasonAccount()
    let res: Response
    try {
        res = await fetch(`${BASE}${path}`, {
            method: opts.method || "GET",
            headers: {
                ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        })
    } catch {
        throw new Error("No connection. Check your network and retry.")
    }
    const data = await res.json().catch(() => ({}))
    if (res.status === 401 && token && onUnauthorized) onUnauthorized()
    if (!res.ok) throw Object.assign(new Error(errMessage(data, res.status)), { detail: data?.detail, status: res.status })
    if (["POST", "PUT", "PATCH", "DELETE"].includes((opts.method || "GET").toUpperCase()) && !path.startsWith("/auth/") && !/preview|validate/.test(path)) rememberReason(opts.body, reasonOwner)
    return data as T
}

export async function uploadPhoto(uri: string): Promise<string> {
    const form = new FormData()
    const name = `photo-${Date.now()}.jpg`
    if (Platform.OS === "web") {
        const blob = await (await fetch(uri)).blob()
        form.append("file", blob, name)
    } else {
        form.append("file", { uri, name, type: "image/jpeg" } as any)
    }
    const res = await fetch(`${BASE}/upload`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(errMessage(data, res.status))
    return data.path
}

export function fileUrl(path: string) {
    return `${BASE}/files/${path}?token=${encodeURIComponent(token)}`
}

export function uid() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export type WorkbookKind = "combined" | "tool" | "stock" | "equipment"

export async function workbookResponse(warehouse?: string, kind: WorkbookKind = "combined"): Promise<Response> {
    const params = [warehouse && `warehouse_id=${encodeURIComponent(warehouse)}`, kind !== "combined" && `kind=${kind}`].filter(Boolean).join("&")
    const response = await fetch(`${BASE}/export/workbook${params ? "?" + params : ""}`, { headers: { Authorization: `Bearer ${token}` } })
    if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(errMessage(data, response.status))
    }
    return response
}

export async function equipmentCsvResponse(warehouse?: string, view: "registry" | "loan" | "handover" = "registry"): Promise<Response> {
    const path = view === "registry" ? "/equipment-csv/export" : `/equipment-linked-csv/export/${view}`
    const response = await fetch(`${BASE}${path}${warehouse ? `?warehouse_id=${encodeURIComponent(warehouse)}` : ""}`, { headers: { Authorization: `Bearer ${token}` } })
    if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(errMessage(data, response.status))
    }
    return response
}
