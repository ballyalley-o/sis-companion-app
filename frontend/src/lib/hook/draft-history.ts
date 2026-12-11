import { useState } from "react"
export function useDraftHistory<T>(initial: T) {
  const [history, setHistory] = useState({ past: [] as T[], present: initial, future: [] as T[] })
  return {
    draft: history.present,
    setDraft(change: T | ((current: T) => T)) {
      setHistory((current) => {
        const next =
          typeof change === "function" ? (change as (value: T) => T)(current.present) : change
        if (JSON.stringify(next) === JSON.stringify(current.present)) return current
        return { past: [...current.past, current.present].slice(-50), present: next, future: [] }
      })
    },
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo() {
      setHistory((current) =>
        current.past.length
          ? {
              past: current.past.slice(0, -1),
              present: current.past[current.past.length - 1],
              future: [current.present, ...current.future],
            }
          : current,
      )
    },
    redo() {
      setHistory((current) =>
        current.future.length
          ? {
              past: [...current.past, current.present],
              present: current.future[0],
              future: current.future.slice(1),
            }
          : current,
      )
    },
  }
}
