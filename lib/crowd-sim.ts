'use client'

import { useEffect, useState } from 'react'

/**
 * SIMULATED station camera (AI Cam) people counts. The real feed is not wired in yet;
 * these numbers are deterministic per stop and drift slowly over time so the UI behaves
 * like a live count. Replace `simulatedWaiting` with the camera API when it exists.
 */

export type CrowdLevel = 'low' | 'medium' | 'high'

export const CROWD_LABEL: Record<CrowdLevel, string> = { low: 'Vắng', medium: 'Vừa', high: 'Đông' }

const REFRESH_MS = 30_000

function hash(n: number) {
  let x = n | 0
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
  return (x ^ (x >>> 16)) >>> 0
}

export function simulatedWaiting(stopId: number, now: number) {
  const base = hash(stopId) % 14 // 0–13 people typical for this stop
  const tick = Math.floor(now / REFRESH_MS)
  const drift = (hash(stopId + tick * 7919) % 5) - 2 // ±2 every refresh
  return Math.max(0, base + drift)
}

export function crowdLevel(waiting: number): CrowdLevel {
  if (waiting >= 10) return 'high'
  if (waiting >= 5) return 'medium'
  return 'low'
}

/** Re-renders on each simulated camera refresh; null until mounted to avoid hydration mismatch. */
export function useCrowdClock() {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), REFRESH_MS)
    return () => clearInterval(id)
  }, [])
  return now
}
