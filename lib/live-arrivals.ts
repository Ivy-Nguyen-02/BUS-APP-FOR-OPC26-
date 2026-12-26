import type { LatLng } from './bus-data'
import { atStop } from './guide-script'
import { prepareRoute } from './route-geometry'

/**
 * Buses at a stop. Where the city reports real ones (withCityFeed) those are used, at real speed.
 * Otherwise positions are simulated from the wall clock on the real routes: every screen (station board,
 * passenger phone) computes the same buses at the same moment. The clock runs TIME_SCALE times
 * faster than real life so a demo shows several arrivals.
 */
export const TIME_SCALE = 10

const BUS_SPEED_MPS = 9 * TIME_SCALE
/** Seconds a bus stands at each stop. */
const DWELL_SEC = 6
/** A bus is announced as about to arrive one minute away, or this close. */
const APPROACH_M = 500
/** That minute on the simulated clock; a simulated bus covers APPROACH_M in less. */
const APPROACH_SEC = 60 / TIME_SCALE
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
  /** Set when this line runs on real buses instead of the simulation. */
  city?: { stopId: string; buses: CityBus[] }
}

/** A real bus heading for a stop, as reported by the city (lib/server/city-arrivals.ts). */
export type CityBus = {
  id: string
  lineKey: string
  plate: string
  /** Distance and predicted time to the stop, when the bus last reported (`at`, ms). */
  meters: number
  seconds: number
  at: number
}
/** `now` is the server's clock when the feed was read. */
export type CityFeed = { now: number; buses: CityBus[] }
/** What a device knows of each stop: a feed, null when there is no live data, absent until the first answer. */
export type CityFeeds = Record<string, CityFeed | null>

const CITY_APPROACH_SEC = 60
/** Reported this close to the stop, the bus counts as being there. */
const CITY_AT_STOP_M = 40
/** A bus predicted to have reached the stop this long ago has left, even if the feed has not caught up. */
const CITY_GONE_SEC = 60

/**
 * The lines of a stop, switched to real buses when the city reports at least one of them there.
 * Never a mix: the simulation runs TIME_SCALE times faster, so its times cannot stand next to real ones.
 */
export function withCityFeed(lines: PreparedLine[], stopId: string, feed: CityFeed | null | undefined): { lines: PreparedLine[]; real: boolean } {
  const known = feed?.buses.filter((b) => lines.some((p) => p.key === b.lineKey)) ?? []
  if (known.length === 0) return { lines, real: false }
  return { lines: lines.map((p) => ({ ...p, city: { stopId, buses: known.filter((b) => b.lineKey === p.key) } })), real: true }
}

/** Between two good answers the last one is kept this long: one failed request to the city pauses it for a minute. */
const CITY_KEEP_MS = 100_000
/** A bus that has not reported for this long is no longer shown as real. */
const CITY_MAX_AGE_MS = 3 * 60_000

function keepFeed(feed: CityFeed | null | undefined, nowMs: number): CityFeed | null {
  if (!feed || nowMs - feed.now > CITY_KEEP_MS) return null
  const buses = feed.buses.filter((b) => nowMs - b.at < CITY_MAX_AGE_MS)
  return buses.length > 0 ? { now: feed.now, buses } : null
}

/** The feeds after /api/arrivals answered for `ids`; `answer` is null when it could not be reached. */
export function mergeCityFeeds(previous: CityFeeds, ids: readonly string[], answer: CityFeeds | null, nowMs: number): CityFeeds {
  return Object.fromEntries(
    ids.map((id) => {
      const feed = answer?.[id]
      // Times are on the server's clock; move them to this device's.
      if (feed) return [id, { now: nowMs, buses: feed.buses.map((b) => ({ ...b, at: b.at + nowMs - feed.now })) }]
      return [id, keepFeed(previous[id], nowMs)]
    }),
  )
}

/** The feeds without those too old to show, for a screen that was asleep; those stops wait for an answer again. */
export function dropOldFeeds(feeds: CityFeeds, nowMs: number): CityFeeds {
  return Object.fromEntries(Object.entries(feeds).filter(([, feed]) => feed === null || nowMs - feed.now <= CITY_KEEP_MS))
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

/**
 * A line reduced to what the countdown at one stop needs: no road, no other stops. Lists of several stops use it
 * instead of downloading every road; buses cannot be put on a map with it.
 */
export function briefLine(line: StationLine, stopId: string): PreparedLine {
  const p = prepareLine(line)
  const k = line.stops.findIndex((s) => s.id === stopId)
  // A second stop, because nobody boards at a line's last one.
  const stops = [line.stops[k], { id: '', name: '', position: line.stops[k].position }]
  return { ...p, points: [], cumulative: [], stopM: [], stopT: [p.stopT[k]], line: { ...line, shape: null, stops } }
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

/** Metres a reported bus still has to go, moved on from its last report at the predicted pace. */
function metersLeft(b: CityBus, secondsLeft: number) {
  return b.seconds > 0 ? b.meters * Math.min(1, Math.max(0, secondsLeft / b.seconds)) : b.meters
}

/** Where the city's buses are, estimated from their distance to the stop measured back along the road. */
function cityPositions(p: PreparedLine, { stopId, buses }: NonNullable<PreparedLine['city']>, nowMs: number): LiveBus[] {
  const k = p.line.stops.findIndex((s) => s.id === stopId)
  if (k === -1) return []
  return buses.flatMap((b) => {
    const left = b.seconds - (nowMs - b.at) / 1000
    if (left < -CITY_GONE_SEC) return []
    const toGo = metersLeft(b, left)
    return [{ id: `${p.key}#${b.id}`, plate: b.plate, position: positionAt(p, p.stopM[k] - toGo), label: p.line.route }]
  })
}

function cityArrivals(p: PreparedLine, { buses }: NonNullable<PreparedLine['city']>, nowMs: number): Arrival[] {
  return buses
    .flatMap((b): Arrival[] => {
      const left = b.seconds - (nowMs - b.at) / 1000
      if (left < -CITY_GONE_SEC) return []
      const etaSec = Math.max(0, left)
      const meters = metersLeft(b, left)
      return [
        {
          tripKey: `${p.key}.live-${b.id}`,
          lineKey: p.key,
          route: p.line.route,
          headsign: p.line.headsign,
          plate: b.plate,
          busId: `${p.key}#${b.id}`,
          etaSec,
          minutes: Math.max(1, Math.ceil(etaSec / 60)),
          meters,
          status: b.meters <= CITY_AT_STOP_M ? 'at-stop' : etaSec <= CITY_APPROACH_SEC || meters <= APPROACH_M ? 'approaching' : 'scheduled',
        },
      ]
    })
    .sort((a, b) => a.etaSec - b.etaSec)
}

/** The real bus the rider is on, heading for the stop where they get off; undefined when the city does not report it there. */
export function cityRide(p: PreparedLine, stopId: string, feed: CityFeed | null | undefined, busId: string, nowMs: number): Arrival | undefined {
  const buses = feed?.buses.filter((b) => b.lineKey === p.key) ?? []
  return cityArrivals(p, { stopId, buses }, nowMs).find((a) => a.busId === busId)
}

export function liveBuses(p: PreparedLine, nowMs: number): LiveBus[] {
  if (p.city) return cityPositions(p, p.city, nowMs)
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
  /** Minutes as shown to riders (on the simulated clock for simulated buses). */
  minutes: number
  /** Road distance to the stop; null for simulated buses. */
  meters: number | null
  status: ArrivalStatus
}

/** Buses of one line heading for a stop, soonest first. Empty when the line does not board there. */
export function lineArrivals(p: PreparedLine, stopId: string, nowMs: number): Arrival[] {
  const k = p.line.stops.findIndex((s) => s.id === stopId)
  if (k === -1 || k === p.line.stops.length - 1) return []
  if (p.city) return p.city.stopId === stopId ? cityArrivals(p, p.city, nowMs) : []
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
      meters: null,
      status: atStop ? 'at-stop' : etaSec <= APPROACH_SEC ? 'approaching' : 'scheduled',
    })
  }
  return list.sort((a, b) => a.etaSec - b.etaSec)
}

/** Upcoming buses at a station across its lines, soonest first, at most `perLine` from each line. */
export function stationArrivals(lines: PreparedLine[], stopId: string, nowMs: number, perLine = 1): Arrival[] {
  return lines.flatMap((p) => lineArrivals(p, stopId, nowMs).slice(0, perLine)).sort((a, b) => a.etaSec - b.etaSec)
}

/** A trip key of a real bus, as made by cityArrivals. */
export const isCityTrip = (tripKey: string) => /\.live-[^.]+$/.test(tripKey)

/**
 * When the bus `tripKey` (from lineArrivals) pulls away from the stop, in ms; for a real bus, when it is taken to
 * have left. Null for a key of another line, or a real bus the city does not report.
 */
export function tripDepartureMs(p: PreparedLine, stopId: string, tripKey: string): number | null {
  if (isCityTrip(tripKey)) {
    const bus = p.city?.buses.find((b) => tripKey === `${p.key}.live-${b.id}`)
    return bus ? bus.at + (bus.seconds + CITY_GONE_SEC) * 1000 : null
  }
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

/** At the stop, or due there now: the city does not always report the last metres of a real bus. */
export const hasArrived = (a: Arrival) => a.status === 'at-stop' || a.etaSec <= 0

export function etaLabel(a: Arrival) {
  if (a.status === 'at-stop') return 'Đã đến'
  if (a.status === 'approaching') return 'Sắp đến'
  return `${a.minutes} phút`
}

/** Spoken announcement for a status change, or null when nothing should be said. */
export function arrivalAnnouncement(a: Arrival, stationName: string) {
  // A bus that is not real is never announced as one.
  const bus = isCityTrip(a.tripKey) ? `Xe số ${a.route}` : `Theo mô phỏng, xe số ${a.route}`
  if (a.status === 'approaching') return `${bus} sắp tới ${atStop(stationName)}.`
  if (a.status === 'at-stop') return `${bus} đã tới ${atStop(stationName)}.`
  return null
}
