import { BUS_ROUTES, NEARBY_STOPS, ROUTE_08_STOPS, type LatLng } from './bus-data'
import { CUMULATIVE_M, STOP_POINT_INDEX, positionAtMeters } from './route-path'

/**
 * Prototype live feed. There is no vehicle backend yet, so bus positions and
 * arrival times are derived from the wall clock: every screen (station board,
 * passenger phone) computes the same buses at the same moment. The clock runs
 * TIME_SCALE times faster than real life so a demo shows several arrivals.
 */
export const TIME_SCALE = 10
export const TRACKED_ROUTE = '08'

const BUS_SPEED_MPS = 9 * TIME_SCALE
const DWELL_SEC = 12
const APPROACH_SEC = 12
const FLEET = ['51B-268.14', '51B-301.77', '51B-142.60', '51B-229.05', '51B-317.42', '51B-190.88']

const STOP_M = STOP_POINT_INDEX.map((i) => CUMULATIVE_M[i])
const STOP_T = STOP_M.map((m, k) => m / BUS_SPEED_MPS + k * DWELL_SEC)
const LAST_STOP = STOP_T.length - 1
const PERIOD = STOP_T[LAST_STOP] + DWELL_SEC
const HEADWAY = PERIOD / FLEET.length

type Service = { route: string; headwaySec: number; offsetSec: number }

export type Station = {
  id: string
  name: string
  street?: string
  position: LatLng
  /** Index in ROUTE_08_STOPS when buses of the tracked route call here. */
  pathStop: number | null
  /** Routes without GPS tracking: timetable only. */
  services: Service[]
}

const TIMETABLE: Record<string, Service[]> = {
  'bach-khoa': [
    { route: '10', headwaySec: 110, offsetSec: 30 },
    { route: '56', headwaySec: 150, offsetSec: 85 },
  ],
  'phu-tho': [
    { route: '08', headwaySec: 95, offsetSec: 40 },
    { route: '38', headwaySec: 130, offsetSec: 10 },
  ],
  'trung-vuong': [
    { route: '93', headwaySec: 100, offsetSec: 60 },
    { route: '150', headwaySec: 140, offsetSec: 20 },
  ],
}

/** The passenger app's "nearby stop" ids that are the same place as a route stop. */
const ALIASES: Record<string, string> = { bk: 'bach-khoa' }

export const DEFAULT_STATION_ID = 'bach-khoa'

export const STATIONS: Station[] = [
  ...ROUTE_08_STOPS.map((stop, i) => ({
    id: stop.id,
    name: stop.name,
    street: NEARBY_STOPS.find((n) => ALIASES[n.id] === stop.id)?.street,
    position: stop.position,
    pathStop: i,
    services: TIMETABLE[stop.id] ?? [],
  })),
  ...NEARBY_STOPS.filter((n) => !ALIASES[n.id]).map((n) => ({
    id: n.id,
    name: n.name,
    street: n.street,
    position: n.position,
    pathStop: null,
    services: TIMETABLE[n.id] ?? [],
  })),
]

export function getStation(id: string | undefined): Station {
  const resolved = id ? (ALIASES[id] ?? id) : DEFAULT_STATION_ID
  return STATIONS.find((s) => s.id === resolved) ?? STATIONS.find((s) => s.id === DEFAULT_STATION_ID)!
}

function mod(value: number, by: number) {
  return ((value % by) + by) % by
}

function destinationOf(route: string) {
  return BUS_ROUTES.find((r) => r.number === route)?.name.split(' – ').at(-1) ?? ''
}

export type LiveBus = { id: string; plate: string; position: LatLng; label: string }

export function liveBuses(nowMs: number): LiveBus[] {
  return FLEET.map((plate, j) => {
    const tau = mod(nowMs / 1000 + j * HEADWAY, PERIOD)
    let k = LAST_STOP
    while (k > 0 && STOP_T[k] > tau) k--
    const moving = tau - STOP_T[k] - DWELL_SEC
    const meters =
      moving <= 0 || k === LAST_STOP ? STOP_M[k] : Math.min(STOP_M[k] + moving * BUS_SPEED_MPS, STOP_M[k + 1])
    return { id: `bus-${j}`, plate, position: positionAtMeters(meters), label: TRACKED_ROUTE }
  })
}

export type ArrivalStatus = 'scheduled' | 'approaching' | 'at-stop'

export type Arrival = {
  /** Identifies one bus calling at one station once; changes when that bus leaves. */
  tripKey: string
  route: string
  destination: string
  plate?: string
  /** Matches LiveBus.id when the bus is tracked. */
  busId?: string
  /** True when the bus has a live position on the map. */
  tracked: boolean
  etaSec: number
  /** Minutes on the simulated clock, as shown to riders. */
  minutes: number
  status: ArrivalStatus
}

function arrival(base: Omit<Arrival, 'minutes' | 'status' | 'etaSec'>, etaSec: number, atStop: boolean): Arrival {
  return {
    ...base,
    etaSec,
    minutes: Math.max(1, Math.ceil((etaSec * TIME_SCALE) / 60)),
    status: atStop ? 'at-stop' : etaSec <= APPROACH_SEC ? 'approaching' : 'scheduled',
  }
}

/** Upcoming buses at a station, soonest first. */
export function liveArrivals(stationId: string, nowMs: number): Arrival[] {
  const station = getStation(stationId)
  const now = nowMs / 1000
  const list: Arrival[] = []

  if (station.pathStop !== null) {
    const k = station.pathStop
    const destination = k === LAST_STOP ? 'Kết thúc tuyến' : destinationOf(TRACKED_ROUTE)
    FLEET.forEach((plate, j) => {
      const t = now + j * HEADWAY
      const rel = mod(t, PERIOD) - STOP_T[k]
      const loop = Math.floor(t / PERIOD)
      const atStop = rel >= 0 && rel < DWELL_SEC
      const trip = rel >= DWELL_SEC ? loop + 1 : loop
      const etaSec = rel < 0 ? -rel : atStop ? 0 : PERIOD - rel
      list.push(
        arrival({ tripKey: `${TRACKED_ROUTE}-${j}-${trip}`, route: TRACKED_ROUTE, destination, plate, busId: `bus-${j}`, tracked: true }, etaSec, atStop),
      )
    })
  }

  for (const service of station.services) {
    const t = now + service.offsetSec
    const rel = mod(t, service.headwaySec)
    const atStop = rel < DWELL_SEC
    const trip = Math.floor(t / service.headwaySec) + (atStop ? 0 : 1)
    list.push(
      arrival(
        { tripKey: `${service.route}-${trip}`, route: service.route, destination: destinationOf(service.route), tracked: false },
        atStop ? 0 : service.headwaySec - rel,
        atStop,
      ),
    )
  }

  return list.sort((a, b) => a.etaSec - b.etaSec)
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
