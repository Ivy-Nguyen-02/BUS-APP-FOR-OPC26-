'use client'

import { useCallback, useEffect, useState } from 'react'
import type { BoardingEntry, BoardingMap } from './live-types'

const POLL_MS = 3000
const NONE: BoardingEntry = { riders: 0, noRiders: false }

/**
 * Boarding confirmations at one stop, shared through the server: what riders tap on the station
 * board or on their phones shows up on the other screens and on the driver's dashboard.
 */
export function useBoarding(stopId: string) {
  const [map, setMap] = useState<BoardingMap>({})

  useEffect(() => {
    let cancelled = false
    async function poll() {
      if (document.visibilityState !== 'visible') return
      try {
        const res = await fetch(`/api/boarding?stop=${encodeURIComponent(stopId)}`, { cache: 'no-store' })
        if (res.ok && !cancelled) setMap((await res.json()) as BoardingMap)
      } catch {
        // Offline: keep showing the last known counts.
      }
    }
    poll()
    const id = setInterval(poll, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [stopId])

  /** Returns false when the server did not accept the confirmation. */
  const send = useCallback(
    async (routeNumber: string, tripKey: string, action: 'board' | 'unboard' | 'none') => {
      try {
        const res = await fetch('/api/boarding', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stopId, routeNumber, tripKey, action }),
        })
        if (!res.ok) return false
        setMap((await res.json()) as BoardingMap)
        return true
      } catch {
        return false
      }
    },
    [stopId],
  )

  /** For the mode for visually impaired riders: also tells the admin page and the device at the stop. */
  const confirm = useCallback(
    async (routeNumber: string, tripKey: string, confirmed: boolean, method: 'voice' | 'button') => {
      try {
        const res = await fetch('/api/boarding/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ station_id: stopId, route_id: routeNumber, bus_id: tripKey, confirmed, method, timestamp: new Date().toISOString() }),
          // Also when the page is being closed.
          keepalive: true,
        })
        return res.ok
      } catch {
        return false
      }
    },
    [stopId],
  )

  return { get: (tripKey: string) => map[tripKey] ?? NONE, send, confirm }
}
