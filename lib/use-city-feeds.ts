'use client'

import { useEffect, useMemo, useState } from 'react'
import { withCityFeed, type CityFeed, type PreparedLine } from './live-arrivals'

const POLL_MS = 15_000
/** A feed this old is dropped, so a lost connection does not leave buses frozen on screen. */
const KEEP_MS = 60_000

/** Real buses heading for each of `ids` (a stable array), refreshed while the page is visible. */
export function useCityFeeds(ids: readonly string[]): Record<string, CityFeed | null> {
  const [feeds, setFeeds] = useState<{ at: number; byStop: Record<string, CityFeed | null> }>({ at: 0, byStop: {} })

  useEffect(() => {
    if (ids.length === 0) return
    const controller = new AbortController()
    async function poll() {
      if (document.visibilityState === 'hidden') return
      try {
        const res = await fetch(`/api/arrivals?stops=${ids.map(encodeURIComponent).join(',')}`, { signal: controller.signal })
        if (!res.ok) throw new Error(String(res.status))
        const body = (await res.json()) as Record<string, CityFeed | null>
        const at = Date.now()
        // Times are on the server's clock; move them to this device's.
        const byStop = Object.fromEntries(
          Object.entries(body).map(([id, feed]) => [
            id,
            feed && { now: at, buses: feed.buses.map((b) => ({ ...b, at: b.at + at - feed.now })) },
          ]),
        )
        setFeeds({ at, byStop })
      } catch {
        if (!controller.signal.aborted) setFeeds((prev) => (Date.now() - prev.at > KEEP_MS ? { at: prev.at, byStop: {} } : prev))
      }
    }
    void poll()
    const id = setInterval(poll, POLL_MS)
    document.addEventListener('visibilitychange', poll)
    return () => {
      controller.abort()
      clearInterval(id)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [ids])

  return feeds.byStop
}

/** One stop's lines, running on real buses when the city reports any for the stop. */
export function useCityLines(stopId: string, lines: PreparedLine[]) {
  const ids = useMemo(() => [stopId], [stopId])
  const feed = useCityFeeds(ids)[stopId]
  return useMemo(() => withCityFeed(lines, stopId, feed), [lines, stopId, feed])
}
