'use client'

import { useEffect, useMemo, useState } from 'react'
import { MAP_COLORS, ROUTE_08_SEGMENTS, ROUTE_08_STOPS, SEGMENTS_PER_LEG, type LatLng } from './bus-data'
import type { GpsFix } from './use-geolocation'

export type TrafficLevel = 'free' | 'busy' | 'jam'

type Chunk = { start: number; end: number; leg: number }

const POINTS: LatLng[] = []
const STOP_INDEX: number[] = []
ROUTE_08_SEGMENTS.forEach((leg, legIndex) => {
  STOP_INDEX[legIndex] = POINTS.length === 0 ? 0 : POINTS.length - 1
  leg.forEach((p, i) => {
    if (legIndex > 0 && i === 0) return
    POINTS.push(p)
  })
})
STOP_INDEX[ROUTE_08_SEGMENTS.length] = POINTS.length - 1

const CHUNKS: Chunk[] = []
for (let leg = 0; leg < ROUTE_08_SEGMENTS.length; leg++) {
  const from = STOP_INDEX[leg]
  const to = STOP_INDEX[leg + 1]
  const size = Math.max(1, Math.ceil((to - from) / SEGMENTS_PER_LEG))
  for (let s = from; s < to; s += size) {
    CHUNKS.push({ start: s, end: Math.min(to, s + size), leg })
  }
}

function distanceMeters(a: LatLng, b: LatLng) {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

// Distance along the route from the first point to each point.
const ALONG: number[] = [0]
for (let i = 1; i < POINTS.length; i++) ALONG[i] = ALONG[i - 1] + distanceMeters(POINTS[i - 1], POINTS[i])

// --- Still simulated: no live traffic, camera or button feeds on this branch yet. ---
const TRAFFIC_PATTERN: TrafficLevel[] = ['free', 'busy', 'free', 'jam', 'busy', 'free', 'free', 'busy', 'jam', 'free', 'busy']
const AVG_SPEED_KMH: Record<TrafficLevel, number> = { free: 28, busy: 16, jam: 6 }
const BASE_WAITING = [4, 12, 7, 5, 9, 15, 6, 3]
// Stand-ins for the two external button systems until their feeds are wired in:
// the boarding-request button at each station, and the stop-request button inside the bus.
// The driver never sets these. The terminal always has someone getting off.
const PICKUP_REQUESTED = [true, true, false, true, false, true, true, false]
const ALIGHT_REQUESTED = [false, true, false, true, false, false, true, true]

/** Beyond this distance from the route line the bus is reported as off route. */
const OFF_ROUTE_METERS = 150
/** A stop counts as passed once the bus is this far beyond it along the route. */
const PASSED_AFTER_METERS = 30
/** Below this GPS speed the bus is treated as stopped, so ETA falls back to traffic averages. */
const MOVING_KMH = 5

function trafficFor(chunkIndex: number, phase: number): TrafficLevel {
  return TRAFFIC_PATTERN[(chunkIndex + phase) % TRAFFIC_PATTERN.length]
}

type Snap = { along: number; segment: number; point: LatLng; offRouteMeters: number }

/** Project a GPS position onto the nearest point of the route polyline. */
function snapToRoute(p: LatLng): Snap {
  const cosLat = Math.cos((p[0] * Math.PI) / 180)
  const toXY = (q: LatLng) => [(q[1] - p[1]) * 111_320 * cosLat, (q[0] - p[0]) * 110_540] as const
  let best: Snap = { along: 0, segment: 0, point: POINTS[0], offRouteMeters: Infinity }
  for (let i = 0; i < POINTS.length - 1; i++) {
    const [ax, ay] = toXY(POINTS[i])
    const [bx, by] = toXY(POINTS[i + 1])
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2))
    const d = Math.hypot(ax + t * dx, ay + t * dy)
    if (d < best.offRouteMeters) {
      const a = POINTS[i]
      const b = POINTS[i + 1]
      best = {
        along: ALONG[i] + t * (ALONG[i + 1] - ALONG[i]),
        segment: i,
        point: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])],
        offRouteMeters: d,
      }
    }
  }
  return best
}

function useClock(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

export const ROUTE_START: LatLng = POINTS[0]

/** Route progress for the bus, driven by the driver's real GPS fix. */
export function useDriverTrip(fix: GpsFix | null) {
  const now = useClock(8000)
  const phase = Math.floor(now / 45_000)
  const waitingTick = Math.floor(now / 8000)

  return useMemo(() => {
    const snap = fix ? snapToRoute(fix.position) : null
    const along = snap?.along ?? null
    const offRouteMeters = snap ? snap.offRouteMeters : null
    const offRoute = snap !== null && snap.offRouteMeters > Math.max(OFF_ROUTE_METERS, fix?.accuracy ?? 0)

    const chunkAtBus = snap ? Math.max(0, CHUNKS.findIndex((c) => snap.segment >= c.start && snap.segment < c.end)) : 0
    const levelAtBus = trafficFor(chunkAtBus, phase)

    const segments = CHUNKS.flatMap((chunk, i) => {
      const color = MAP_COLORS[trafficFor(i, phase)]
      const passed = { color: MAP_COLORS.passed, weight: 6, opacity: 0.7 }
      if (!snap || chunk.start > snap.segment) return [{ positions: POINTS.slice(chunk.start, chunk.end + 1), color, weight: 8 }]
      if (chunk.end <= snap.segment) return [{ positions: POINTS.slice(chunk.start, chunk.end + 1), ...passed }]
      return [
        { positions: [...POINTS.slice(chunk.start, snap.segment + 1), snap.point], ...passed },
        { positions: [snap.point, ...POINTS.slice(snap.segment + 1, chunk.end + 1)], color, weight: 8 },
      ]
    })

    const speedForEta = fix?.speedKmh != null && fix.speedKmh >= MOVING_KMH ? fix.speedKmh : AVG_SPEED_KMH[levelAtBus]
    const waitingJitter = (stop: number) => ((waitingTick + stop * 3) % 3) - 1

    const stops = ROUTE_08_STOPS.map((stop, i) => {
      const stopAlong = ALONG[STOP_INDEX[i]]
      const passed = along !== null && along > stopAlong + PASSED_AFTER_METERS
      const meters = along === null ? null : Math.max(0, stopAlong - along) + (offRoute ? (offRouteMeters ?? 0) : 0)
      const etaMin = meters === null ? null : Math.max(1, Math.round(meters / ((speedForEta * 1000) / 60)))
      return {
        ...stop,
        order: i,
        passed,
        meters,
        etaMin,
        waiting: Math.max(0, BASE_WAITING[i] + waitingJitter(i)),
        pickupRequested: PICKUP_REQUESTED[i],
        alightRequested: ALIGHT_REQUESTED[i],
      }
    })

    const trafficAhead = CHUNKS.slice(chunkAtBus, chunkAtBus + 4).map((_, offset) => trafficFor(chunkAtBus + offset, phase))

    return {
      stops,
      nextStop: stops.find((s) => !s.passed) ?? stops[stops.length - 1],
      segments,
      levelAtBus,
      trafficAhead,
      offRoute,
      offRouteMeters,
    }
  }, [fix, phase, waitingTick])
}
