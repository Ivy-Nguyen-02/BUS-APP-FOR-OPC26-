'use client'

import { useCallback } from 'react'
import { createPersistentStore } from './persistent-store'

/**
 * Boarding confirmations per station and bus trip. Kept in this browser's
 * storage, so the station board, passenger app and driver dashboard only see
 * each other's confirmations when opened in the same browser. A shared
 * backend is needed before separate devices can exchange them.
 */
export type BoardingEntry = { count: number; skip: boolean; at: number }
type BoardingMap = Record<string, BoardingEntry>

const KEY = 'smartbus:boarding'
const KEEP_MS = 15 * 60 * 1000
const EMPTY: BoardingMap = {}
const NONE: BoardingEntry = { count: 0, skip: false, at: 0 }

const useBoardingMap = createPersistentStore<BoardingMap>(KEY, EMPTY)

function readFresh(): BoardingMap {
  try {
    return (JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as BoardingMap) ?? {}
  } catch {
    return {}
  }
}

export function useBoarding() {
  const [map, setMap] = useBoardingMap()

  const update = useCallback(
    (stationId: string, tripKey: string, change: (entry: BoardingEntry) => { count: number; skip: boolean }) => {
      const now = Date.now()
      const key = `${stationId}|${tripKey}`
      const current = readFresh()
      const next: BoardingMap = {}
      for (const [k, entry] of Object.entries(current)) {
        if (now - entry.at < KEEP_MS) next[k] = entry
      }
      const changed = change(current[key] ?? NONE)
      next[key] = { count: Math.max(0, changed.count), skip: changed.skip, at: now }
      setMap(next)
    },
    [setMap],
  )

  return {
    get: (stationId: string, tripKey: string) => map[`${stationId}|${tripKey}`] ?? NONE,
    /** Add (or with a negative number, remove) riders who will board. */
    addRiders: (stationId: string, tripKey: string, delta: number) =>
      update(stationId, tripKey, (e) => ({ count: e.count + delta, skip: false })),
    /** Report that nobody at the station boards this bus. */
    markNoRiders: (stationId: string, tripKey: string) => update(stationId, tripKey, () => ({ count: 0, skip: true })),
    /** Most recent confirmation made at a station within the last few minutes. */
    latestFor: (stationId: string, withinMs = 3 * 60 * 1000) => {
      let latest: BoardingEntry | null = null
      for (const [k, entry] of Object.entries(map)) {
        if (!k.startsWith(`${stationId}|`) || Date.now() - entry.at > withinMs) continue
        if (!latest || entry.at > latest.at) latest = entry
      }
      return latest
    },
  }
}
