import { useCallback } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useFocusEffect } from "expo-router"
import { api } from "lib/api"

// Avoid repeat reads on quick screen changes, while respecting invalidation.
export const API_STALE_TIME = 15_000
export function useApi<T = any>(path: string | null) {
    const client = useQueryClient()
    const q = useQuery<T>({ queryKey: [path], queryFn: () => api<T>(path as string), enabled: !!path, staleTime: API_STALE_TIME })
    useFocusEffect(useCallback(() => {
        if (!path) return
        void client.fetchQuery<T>({ queryKey: [path], queryFn: () => api<T>(path), staleTime: API_STALE_TIME }).catch(() => {})
    }, [path, client]))
    return q
}

export function fmtDate(s?: string | null) {
    if (!s) return "—"
    const d = new Date(s)
    return d.toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
}
