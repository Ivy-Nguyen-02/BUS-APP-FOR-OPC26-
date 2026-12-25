'use client'

import { useEffect, useMemo, useState } from 'react'
import { MAP_COLORS } from './bus-data'
import { prepareRoute, type SimRoute } from './route-geometry'

export type { SimRoute }

export type TrafficLevel = 'free' | 'busy' | 'jam'

const TRAFFIC_PATTERN: TrafficLevel[] = ['free', 'busy', 'free', 'jam', 'busy', 'free', 'free', 'busy', 'jam', 'free', 'busy']
const TICK_MS = 1000
const PLANNED_TICKS_PER_POINT = 1.6
const TICKS_PER_POINT: Record<TrafficLevel, number> = { free: 1, busy: 2, jam: 4 }
const AVG_SPEED_KMH: Record<TrafficLevel, number> = { free: 28, busy: 16, jam: 6 }
/** Seconds the bus stands at each stop, and at the terminus before the demo loops. */
const DWELL_TICKS = 4
const TERMINUS_TICKS = 6

function trafficFor(chunkIndex: number, phase: number): TrafficLevel {
  return TRAFFIC_PATTERN[(chunkIndex + phase) % TRAFFIC_PATTERN.length]
}

/** Simulated people waiting at stop i: stable per stop, a little jitter over time. */
export function baseWaiting(i: number) {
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
