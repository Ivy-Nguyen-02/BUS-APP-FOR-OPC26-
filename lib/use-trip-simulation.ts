'use client'

import { useEffect, useMemo, useState } from 'react'
import { MAP_COLORS, SEGMENTS_PER_LEG, type LatLng } from './bus-data'

export type TrafficLevel = 'free' | 'busy' | 'jam'

/** One direction of a route as the simulation needs it. */
export type SimRoute = {
  stops: { id: string; name: string; position: LatLng }[]
  /** Road geometry; when missing the bus drives straight from stop to stop. */
  shape: LatLng[] | null
}

type Chunk = { start: number; end: number; leg: number }

const TRAFFIC_PATTERN: TrafficLevel[] = ['free', 'busy', 'free', 'jam', 'busy', 'free', 'free', 'busy', 'jam', 'free', 'busy']
const TICK_MS = 1000
/** Distance between two simulation points: the bus moves one point per tick in free traffic. */
const STEP_METERS = 40
const PLANNED_TICKS_PER_POINT = 1.6
const TICKS_PER_POINT: Record<TrafficLevel, number> = { free: 1, busy: 2, jam: 4 }
const AVG_SPEED_KMH: Record<TrafficLevel, number> = { free: 28, busy: 16, jam: 6 }
/** Seconds the bus stands at each stop, and at the terminus before the demo loops. */
const DWELL_TICKS = 4
const TERMINUS_TICKS = 6
/** The demo starts a few stops before this one, so the interesting part shows up quickly. */
const FOCUS_STOP_ID = 'bay-hien'
const STOPS_BEFORE_FOCUS = 3

function distanceMeters(a: LatLng, b: LatLng) {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Points every STEP_METERS along the line, so the bus moves at an even pace on long straight roads. */
function resample(line: LatLng[]): LatLng[] {
  const out: LatLng[] = [line[0]]
  let carried = 0
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    const length = distanceMeters(a, b)
    let at = STEP_METERS - carried
    while (at < length) {
      const t = at / length
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      at += STEP_METERS
    }
    carried = length - (at - STEP_METERS)
  }
  const last = line[line.length - 1]
  if (distanceMeters(out[out.length - 1], last) > 1) out.push(last)
  return out
}

/** A stop further than this from the road geometry is treated as not covered by it. */
const OFF_ROUTE_METERS = 150

function cumulativeOf(points: LatLng[]) {
  const out = [0]
  for (let i = 1; i < points.length; i++) out.push(out[i - 1] + distanceMeters(points[i - 1], points[i]))
  return out
}

/**
 * Where each stop is on the road geometry: the closest point after the last stop found, looking
 * only a limited distance ahead, so a road that passes near the same place again later (loops,
 * U-turns, the other side of the street) is not matched too early or too late.
 * A stop the geometry does not pass (missing data, terminus inside a depot) gets -1.
 */
function matchStops(route: SimRoute, points: LatLng[], cumulative: number[]) {
  const index: number[] = []
  let cursor = 0
  let lastFound: LatLng | null = null
  for (const stop of route.stops) {
    let from = cursor
    let window: number
    if (lastFound) {
      window = Math.max(3000, distanceMeters(lastFound, stop.position) * 3 + 1000)
    } else {
      // Nothing matched yet: the first time the road passes the stop, not the closest pass
      // anywhere (on a loop route the end comes back to the first stop).
      from = points.findIndex((p) => distanceMeters(p, stop.position) <= OFF_ROUTE_METERS)
      if (from === -1) {
        index.push(-1)
        continue
      }
      window = 300
    }
    let best = -1
    let bestDistance = Infinity
    for (let k = from; k < points.length && cumulative[k] - cumulative[from] <= window; k++) {
      const d = distanceMeters(points[k], stop.position)
      if (d < bestDistance) (best = k), (bestDistance = d)
    }
    if (best !== -1 && bestDistance <= OFF_ROUTE_METERS && (lastFound === null || best > cursor)) {
      index.push(best)
      cursor = best
      lastFound = stop.position
    } else {
      index.push(-1)
    }
  }
  return index
}

/**
 * Everything that depends only on the route, computed once per route. The bus follows the road
 * geometry between two stops that are both on it, and drives straight between the others.
 */
export function prepareRoute(route: SimRoute) {
  const shape = route.shape && route.shape.length >= 2 ? resample(route.shape) : null
  const onShape = shape ? matchStops(route, shape, cumulativeOf(shape)) : route.stops.map(() => -1)

  const points: LatLng[] = []
  const stopIndex: number[] = []
  route.stops.forEach((stop, i) => {
    if (i === 0) {
      points.push(onShape[0] !== -1 ? shape![onShape[0]] : stop.position)
      stopIndex.push(0)
      return
    }
    const from = onShape[i - 1]
    const to = onShape[i]
    const leg =
      shape && from !== -1 && to > from
        ? shape.slice(from, to + 1)
        : resample([points[points.length - 1], stop.position])
    points.push(...leg.slice(1))
    if (leg.length < 2) points.push(stop.position)
    stopIndex.push(points.length - 1)
  })
  const cumulative = cumulativeOf(points)

  const chunks: Chunk[] = []
  for (let leg = 0; leg < stopIndex.length - 1; leg++) {
    const from = stopIndex[leg]
    const to = stopIndex[leg + 1]
    const size = Math.max(1, Math.ceil((to - from) / SEGMENTS_PER_LEG))
    for (let s = from; s < to; s += size) chunks.push({ start: s, end: Math.min(to, s + size), leg })
  }

  const focus = route.stops.findIndex((s) => s.id === FOCUS_STOP_ID)
  const startStop = focus > 0 ? Math.max(0, focus - STOPS_BEFORE_FOCUS) : 0
  const startIndex = stopIndex[startStop] ?? 0

  /** For checks: which stops the road geometry passes. */
  const stopsOnRoad = onShape.map((k) => k !== -1)
  return { points, cumulative, stopIndex, stopAtPoint: new Map(stopIndex.map((p, s) => [p, s])), chunks, startIndex, stopsOnRoad }
}

function trafficFor(chunkIndex: number, phase: number): TrafficLevel {
  return TRAFFIC_PATTERN[(chunkIndex + phase) % TRAFFIC_PATTERN.length]
}

/** Simulated people waiting at stop i: stable per stop, a little jitter over time. */
function baseWaiting(i: number) {
  return ((i * 7 + 3) % 13) + 2
}

export function useTripSimulation(route: SimRoute) {
  const sim = useMemo(() => prepareRoute(route), [route])
  const [state, setState] = useState({ index: sim.startIndex, ticks: 0, carry: 0, dwell: 0, dwelled: 0 })

  // A different route starts over at its own starting point.
  const [prevSim, setPrevSim] = useState(sim)
  if (prevSim !== sim) {
    setPrevSim(sim)
    setState({ index: sim.startIndex, ticks: 0, carry: 0, dwell: 0, dwelled: 0 })
  }

  const { points, cumulative, stopIndex, stopAtPoint, chunks, startIndex } = sim
  const chunkAt = (index: number) => Math.max(0, chunks.findIndex((c) => index >= c.start && index < c.end))
  const phase = Math.floor(state.ticks / 45)
  const chunkAtBus = chunkAt(state.index)
  const levelAtBus = trafficFor(chunkAtBus, phase)

  useEffect(() => {
    const id = setInterval(() => {
      setState((prev) => {
        const ticks = prev.ticks + 1
        if (prev.dwell > 0) {
          // Standing at a stop; at the terminus the demo starts over once the wait ends.
          if (prev.dwell === 1 && prev.index >= points.length - 1) return { index: startIndex, ticks: 0, carry: 0, dwell: 0, dwelled: 0 }
          return { ...prev, ticks, dwell: prev.dwell - 1, dwelled: prev.dwelled + 1 }
        }
        const level = trafficFor(chunkAt(prev.index), Math.floor(prev.ticks / 45))
        const carry = prev.carry + 1
        const advance = carry >= TICKS_PER_POINT[level]
        const index = Math.min(points.length - 1, advance ? prev.index + 1 : prev.index)
        const arrived = advance && stopAtPoint.has(index)
        const dwell = !arrived ? 0 : index >= points.length - 1 ? TERMINUS_TICKS : DWELL_TICKS
        return { index, ticks, carry: advance ? 0 : carry, dwell, dwelled: prev.dwelled }
      })
    }, TICK_MS)
    return () => clearInterval(id)
    // chunkAt only reads `chunks`, which belongs to `sim`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim])

  return useMemo(() => {
    const position = points[state.index]

    const segments = chunks.flatMap((chunk, i) => {
      const color = MAP_COLORS[trafficFor(i, phase)]
      if (chunk.end <= state.index) {
        return [{ positions: points.slice(chunk.start, chunk.end + 1), color: MAP_COLORS.passed, weight: 6, opacity: 0.7 }]
      }
      if (chunk.start < state.index) {
        return [
          { positions: points.slice(chunk.start, state.index + 1), color: MAP_COLORS.passed, weight: 6, opacity: 0.7 },
          { positions: points.slice(state.index, chunk.end + 1), color, weight: 8 },
        ]
      }
      return [{ positions: points.slice(chunk.start, chunk.end + 1), color, weight: 8 }]
    })

    // While the bus stands at a stop that stop is still "next" (0 m); it counts as passed once the bus leaves.
    const atStop = state.dwell > 0
    const found = stopIndex.findIndex((p) => (atStop ? p >= state.index : p > state.index))
    const nextStopIdx = found === -1 ? stopIndex.length - 1 : found
    const waitingJitter = (stop: number) => (((state.ticks >> 3) + stop * 3) % 3) - 1

    const upcoming = route.stops.map((stop, i) => {
      const meters = i >= nextStopIdx ? Math.max(0, cumulative[stopIndex[i]] - cumulative[state.index]) : 0
      const etaMin = meters < 1 ? 0 : Math.max(1, Math.round(meters / ((AVG_SPEED_KMH[levelAtBus] * 1000) / 60)))
      return {
        ...stop,
        order: i,
        passed: i < nextStopIdx,
        meters,
        etaMin,
        waiting: Math.max(0, baseWaiting(i) + waitingJitter(i)),
      }
    })

    // Scheduled stops are part of the plan, so time spent standing at them is not delay.
    const plannedIndex = startIndex + (state.ticks - state.dwelled) / PLANNED_TICKS_PER_POINT
    const deviationSeconds = Math.round((plannedIndex - state.index) * PLANNED_TICKS_PER_POINT * 6)

    const trafficAhead = chunks.slice(chunkAtBus, chunkAtBus + 4).map((_, offset) => trafficFor(chunkAtBus + offset, phase))

    return {
      position,
      segments,
      stops: upcoming,
      nextStop: upcoming[nextStopIdx],
      atStop,
      levelAtBus,
      trafficAhead,
      deviationSeconds,
      speedKmh: atStop ? 0 : AVG_SPEED_KMH[levelAtBus],
    }
  }, [state, phase, chunkAtBus, levelAtBus, route, points, cumulative, stopIndex, chunks, startIndex])
}
