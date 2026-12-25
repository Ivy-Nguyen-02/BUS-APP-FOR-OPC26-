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
  const u = (hash(stopId) % 1000) / 1000
  const base = Math.floor(u ** 2.5 * 14) // 0–13 people typical for this stop; most stops are quiet
  const tick = Math.floor(now / REFRESH_MS)
  const drift = (hash(stopId + tick * 7919) % 5) - 2 // ±2 every refresh
  return Math.max(0, base + drift)
}

/** The same count for stops known by a text id (our database) instead of a number. */
export function simulatedWaitingAt(stopId: string, now: number) {
  return simulatedWaiting(hashText(stopId), now)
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

/**
 * SIMULATED onboard camera (AI Cam) count for the next bus arriving at a stop.
 * Capacity follows the bus type used on each route; the load rises at rush hour and
 * drifts every refresh. Replace with the onboard camera feed when it is connected.
 */

export type BusLoad = {
  onboard: number
  seats: number
  standing: number
  seatsFree: number
  standingFree: number
  level: 'seats' | 'standing' | 'full'
}

/** Seats and standing places by route (simulated fleet: large bus on 08, medium on 50/52). */
const BUS_CAPACITY: Record<string, { seats: number; standing: number }> = {
  '8': { seats: 30, standing: 50 },
  '50': { seats: 26, standing: 34 },
  '52': { seats: 26, standing: 34 },
}
const DEFAULT_CAPACITY = { seats: 26, standing: 34 }

function hashText(text: string) {
  let h = 0
  for (let i = 0; i < text.length; i++) h = Math.imul(h, 31) + text.charCodeAt(i)
  return hash(h)
}

/** 0.25 off-peak … 1 at the morning and evening peaks. */
function rushFactor(now: number) {
  const d = new Date(now)
  const hour = d.getHours() + d.getMinutes() / 60
  const peak = (center: number, width: number) => Math.exp(-(((hour - center) / width) ** 2))
  return 0.25 + 0.75 * Math.max(peak(7, 1.5), peak(17.5, 1.7))
}

export function simulatedBusLoad(routeRef: string, directionKey: string, stopId: number | string, now: number): BusLoad {
  const { seats, standing } = BUS_CAPACITY[routeRef] ?? DEFAULT_CAPACITY
  const capacity = seats + standing
  const tick = Math.floor(now / REFRESH_MS)
  const seed = hashText(`${directionKey}:${stopId}`)
  const base = 0.15 + (seed % 100) / 100 / 2 // 0.15–0.65 of capacity for this stop
  const drift = ((hash(seed + tick * 104729) % 21) - 10) / 100 // ±10% every refresh
  const ratio = Math.min(1, Math.max(0.05, base * (0.6 + rushFactor(now)) + drift))
  const onboard = Math.round(ratio * capacity)
  const seatsFree = Math.max(0, seats - onboard)
  const standingFree = Math.max(0, capacity - Math.max(onboard, seats))
  return {
    onboard,
    seats,
    standing,
    seatsFree,
    standingFree,
    level: seatsFree > 0 ? 'seats' : standingFree > 0 ? 'standing' : 'full',
  }
}
