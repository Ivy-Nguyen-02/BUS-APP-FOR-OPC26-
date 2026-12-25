import type { LatLng } from './bus-data'
import { prepareRoute } from './route-geometry'

/**
 * Prototype live feed. Routes, stops and road geometry come from the database, but there is no
 * vehicle GPS yet, so bus positions are derived from the wall clock: every screen (station board,
 * passenger phone) computes the same buses at the same moment. The clock runs TIME_SCALE times
 * faster than real life so a demo shows several arrivals.
 */
export const TIME_SCALE = 10

const BUS_SPEED_MPS = 9 * TIME_SCALE
/** Seconds a bus stands at each stop. */
const DWELL_SEC = 6
/** A bus this close (in seconds) is announced as about to arrive. */
const APPROACH_SEC = 10
const MAX_FLEET = 14

/** One direction of a route calling at a station, as served by /api/stops/<id>. */
export type StationLine = {
  route: string
  direction: number
  headsign: string
  color?: string
  stops: { id: string; name: string; position: LatLng }[]
  shape: LatLng[] | null
}

export type StationData = {
  id: string
  name: string
  street: string | null
  position: LatLng
  lines: StationLine[]
}

export type PreparedLine = {
  key: string
  line: StationLine
  /** The road the buses follow, for drawing on the map. */
  points: LatLng[]
  cumulative: number[]
  stopM: number[]
  /** Seconds after departure at which a bus reaches each stop. */
  stopT: number[]
  period: number
  fleet: number
  headway: number
  phase: number
}

function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

function mod(value: number, by: number) {
  return ((value % by) + by) % by
}

/** Everything that depends only on the line; compute once and reuse on every tick. */
export function prepareLine(line: StationLine): PreparedLine {
  const key = `${line.route}.${line.direction}`
  const { points, cumulative, stopIndex } = prepareRoute({ stops: line.stops, shape: line.shape })
  const stopM = stopIndex.map((i) => cumulative[i])
  const stopT = stopM.map((m, k) => m / BUS_SPEED_MPS + k * DWELL_SEC)
  const period = stopT[stopT.length - 1] + DWELL_SEC
  const seed = hash(key)
  // Each line gets its own rhythm so buses of different routes do not arrive in lockstep.
  const fleet = Math.min(MAX_FLEET, Math.max(1, Math.round(period / (70 + (seed % 60)))))
  return { key, line, points, cumulative, stopM, stopT, period, fleet, headway: period / fleet, phase: seed % 1000 }
}

function positionAt(p: PreparedLine, meters: number): LatLng {
  const last = p.points.length - 1
  if (meters <= 0) return p.points[0]
  if (meters >= p.cumulative[last]) return p.points[last]
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (p.cumulative[mid] <= meters) lo = mid
    else hi = mid
  }
  const span = p.cumulative[hi] - p.cumulative[lo]
  const t = span === 0 ? 0 : (meters - p.cumulative[lo]) / span
  const a = p.points[lo]
  const b = p.points[hi]
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

function plateOf(p: PreparedLine, bus: number) {
  const n = hash(`${p.key}#${bus}`)
  return `51B-${100 + (n % 900)}.${String((n >>> 10) % 100).padStart(2, '0')}`
}

export type LiveBus = { id: string; plate: string; position: LatLng; label: string }

export function liveBuses(p: PreparedLine, nowMs: number): LiveBus[] {
  const lastStop = p.stopT.length - 1
  return Array.from({ length: p.fleet }, (_, j) => {
    const tau = mod(nowMs / 1000 + p.phase + j * p.headway, p.period)
    let lo = 0
    let hi = lastStop
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (p.stopT[mid] <= tau) lo = mid
      else hi = mid - 1
    }
    const moving = tau - p.stopT[lo] - DWELL_SEC
    const meters = moving <= 0 || lo === lastStop ? p.stopM[lo] : Math.min(p.stopM[lo] + moving * BUS_SPEED_MPS, p.stopM[lo + 1])
    return { id: `${p.key}#${j}`, plate: plateOf(p, j), position: positionAt(p, meters), label: p.line.route }
  })
}

export type ArrivalStatus = 'scheduled' | 'approaching' | 'at-stop'

export type Arrival = {
  /** Identifies one bus calling at one stop once; changes when that bus leaves. */
  tripKey: string
  lineKey: string
  route: string
  headsign: string
  plate: string
  /** Matches LiveBus.id. */
  busId: string
  etaSec: number
  /** Minutes on the simulated clock, as shown to riders. */
  minutes: number
  status: ArrivalStatus
}

/** Buses of one line heading for a stop, soonest first. Empty when the line does not board there. */
export function lineArrivals(p: PreparedLine, stopId: string, nowMs: number): Arrival[] {
  const k = p.line.stops.findIndex((s) => s.id === stopId)
  if (k === -1 || k === p.line.stops.length - 1) return []
  const list: Arrival[] = []
  for (let j = 0; j < p.fleet; j++) {
    const t = nowMs / 1000 + p.phase + j * p.headway
    const rel = mod(t, p.period) - p.stopT[k]
    const loop = Math.floor(t / p.period)
    const atStop = rel >= 0 && rel < DWELL_SEC
    const etaSec = rel < 0 ? -rel : atStop ? 0 : p.period - rel
    list.push({
      tripKey: `${p.key}.${j}.${rel >= DWELL_SEC ? loop + 1 : loop}`,
      lineKey: p.key,
      route: p.line.route,
      headsign: p.line.headsign,
      plate: plateOf(p, j),
      busId: `${p.key}#${j}`,
      etaSec,
      minutes: Math.max(1, Math.ceil((etaSec * TIME_SCALE) / 60)),
      status: atStop ? 'at-stop' : etaSec <= APPROACH_SEC ? 'approaching' : 'scheduled',
    })
  }
  return list.sort((a, b) => a.etaSec - b.etaSec)
}

/** Upcoming buses at a station across its lines, soonest first, at most `perLine` from each line. */
export function stationArrivals(lines: PreparedLine[], stopId: string, nowMs: number, perLine = 1): Arrival[] {
  return lines.flatMap((p) => lineArrivals(p, stopId, nowMs).slice(0, perLine)).sort((a, b) => a.etaSec - b.etaSec)
}

/** When the bus `tripKey` (from lineArrivals) pulls away from the stop, in ms. Null for a key of another line. */
export function tripDepartureMs(p: PreparedLine, stopId: string, tripKey: string): number | null {
  const k = p.line.stops.findIndex((s) => s.id === stopId)
  const [loop, bus] = tripKey.split('.').reverse().map(Number)
  if (k === -1 || !tripKey.startsWith(`${p.key}.`) || !Number.isInteger(loop) || !Number.isInteger(bus)) return null
  return (loop * p.period + p.stopT[k] + DWELL_SEC - p.phase - bus * p.headway) * 1000
}

export type RideStatus = {
  /** Index in the line's stops of the last stop reached. */
  at: number
  /** Stops still to go, counting the one where the rider gets off; 0 on arrival. */
  remaining: number
  /** Minutes on the simulated clock until the rider's stop. */
  minutes: number
  arrived: boolean
}

/**
 * Progress of a ride that left stop `from` at `leftAtMs`, towards stop `to` (indexes in the line's stops).
 * The bus is taken to pull away DWELL_SEC after reaching a stop, as in liveBuses.
 */
export function rideStatus(p: PreparedLine, from: number, to: number, leftAtMs: number, nowMs: number): RideStatus {
  const t = p.stopT[from] + DWELL_SEC + (nowMs - leftAtMs) / 1000
  let at = from
  while (at < to && p.stopT[at + 1] <= t) at++
  const left = Math.max(0, p.stopT[to] - t)
  return { at, remaining: to - at, minutes: Math.ceil((left * TIME_SCALE) / 60), arrived: at >= to }
}

export function etaLabel(a: Arrival) {
  if (a.status === 'at-stop') return 'Đã đến'
  if (a.status === 'approaching') return 'Sắp đến'
  return `${a.minutes} phút`
}

/** Spoken announcement for a status change, or null when nothing should be said. */
export function arrivalAnnouncement(a: Arrival, stationName: string) {
  if (a.status === 'approaching') return `Xe buýt số ${a.route} sắp đến trạm ${stationName}.`
  if (a.status === 'at-stop') return `Xe buýt số ${a.route} đã đến trạm ${stationName}. Xin mời hành khách lên xe.`
  return null
}
