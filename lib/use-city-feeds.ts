'use client'

import { useEffect, useMemo, useState } from 'react'
import { dropOldFeeds, mergeCityFeeds, withCityFeed, type CityFeeds, type PreparedLine } from './live-arrivals'

const POLL_MS = 15_000
const TIMEOUT_MS = 10_000

/** Real buses heading for each of `ids` (a stable array), refreshed while the page is visible. */
export function useCityFeeds(ids: readonly string[], pollMs = POLL_MS): CityFeeds {
  const [feeds, setFeeds] = useState<CityFeeds>({})

  useEffect(() => {
    if (ids.length === 0) return
    let stopped = false
    let request: AbortController | undefined
    async function poll() {
      if (document.visibilityState === 'hidden') return
      request?.abort()
      const mine = (request = new AbortController())
      const timer = setTimeout(() => mine.abort(), TIMEOUT_MS)
      setFeeds((previous) => dropOldFeeds(previous, Date.now()))
      let answer: CityFeeds | null = null
      try {
        const res = await fetch(`/api/arrivals?stops=${ids.map(encodeURIComponent).join(',')}`, { signal: mine.signal })
        if (res.ok) answer = (await res.json()) as CityFeeds
      } catch {
        // Offline: the last answer is kept for a while, then the simulation takes over.
      }
      clearTimeout(timer)
      if (!stopped && request === mine) setFeeds((previous) => mergeCityFeeds(previous, ids, answer, Date.now()))
    }
    void poll()
    const id = setInterval(poll, pollMs)
    document.addEventListener('visibilitychange', poll)
    return () => {
      stopped = true
      request?.abort()
      clearInterval(id)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [ids, pollMs])

  return feeds
}

/** How long a screen waits to hear whether there are real buses before it shows simulated ones. */
export const PATIENCE_MS = 3500

/** True for the first moments, while simulated buses would only flash by before the real ones. */
export function useWaitForCity() {
  const [waiting, setWaiting] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setWaiting(false), PATIENCE_MS)
    return () => clearTimeout(timer)
  }, [])
  return waiting
}

/** One stop's lines, running on real buses when the city reports any for the stop. */
export function useCityLines(stopId: string, lines: PreparedLine[]) {
  const ids = useMemo(() => [stopId], [stopId])
  const feed = useCityFeeds(ids)[stopId]
  const waiting = useWaitForCity() && feed === undefined
  return useMemo(() => ({ ...withCityFeed(lines, stopId, feed), waiting }), [lines, stopId, feed, waiting])
}
