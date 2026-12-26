import 'server-only'

import { asc, eq } from 'drizzle-orm'
import type { LatLng } from '@/lib/bus-data'
import { getDb } from '@/lib/db'
import { routeDirections, routeStops, routes, stops } from '@/lib/db/schema'
import type { BoxStop, MapBox, NearStop, Place, PlanLeg, PlanOption, PlanResult, PlanStop } from '@/lib/plan-types'

/**
 * Trip planner over the routes and stops in the database: walk to a stop, ride one bus or two, walk on.
 *
 * Times are estimates, not a timetable lookup: buses average RIDE_KMH along the chain of stops,
 * the rider waits half the route's headway, and walks WALK_M_PER_MIN along streets that are
 * WALK_DETOUR times longer than the straight line.
 */
const RIDE_KMH = 20
const WALK_M_PER_MIN = 75
const WALK_DETOUR = 1.3
const MAX_WALK_M = 800
const WIDE_WALK_M = 1500
const TRANSFER_WALK_M = 300
/** A change of bus costs this much on top of the wait, so a direct bus wins a near tie. */
const TRANSFER_PENALTY_MIN = 5
const DEFAULT_WAIT_MIN = 8
const MAX_WAIT_MIN = 15
const WALK_ONLY_M = 1200
const MAX_OPTIONS = 4
const CELL = 0.004 // degrees, about 440 m

type Stop = { id: string; name: string; street: string | null; lat: number; lng: number; norm: string }
type Direction = {
  route: string
  direction: number
  headsign: string
  color: string | null
  fareVnd: number | null
  waitMin: number
  stops: Stop[]
  /** Kilometres from the first stop along the chain of stops. */
  km: number[]
}
type Network = { stops: Stop[]; directions: Direction[]; grid: Map<string, Stop[]>; /** Stops where a bus can be boarded, not only left. */ boardable: Set<Stop>; loadedAt: number }

function meters(aLat: number, aLng: number, bLat: number, bLng: number) {
  const toRad = Math.PI / 180
  const h = Math.sin(((bLat - aLat) * toRad) / 2) ** 2 + Math.cos(aLat * toRad) * Math.cos(bLat * toRad) * Math.sin(((bLng - aLng) * toRad) / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

/** Stops around a point where a bus can be boarded, nearest first. Distances are straight lines, in metres. */
export async function nearestStops(lat: number, lng: number, limit = 3, radius = 5000): Promise<NearStop[]> {
  const network = await getNetwork()
  return [...near(network, lat, lng, radius)]
    .filter(([s]) => network.boardable.has(s))
    .sort((a, b) => a[1] - b[1])
    .slice(0, limit)
    .map(([s, m]) => ({ id: s.id, name: s.name, street: s.street, position: [s.lat, s.lng], meters: Math.round(m) }))
}

/** Every stop inside a map area where a bus can be boarded. */
export async function stopsInBox({ south, west, north, east }: MapBox): Promise<BoxStop[]> {
  const { boardable } = await getNetwork()
  return [...boardable]
    .filter((s) => s.lat >= south && s.lat <= north && s.lng >= west && s.lng <= east)
    .map((s) => ({ id: s.id, name: s.name, position: [s.lat, s.lng] }))
}

/** "Đại học Bách Khoa" → "dai hoc bach khoa" */
export function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const cellOf = (lat: number, lng: number) => `${Math.floor(lat / CELL)}:${Math.floor(lng / CELL)}`

let cached: Network | null = null
const CACHE_MS = 5 * 60_000

/** Every active route direction with its stops, kept in memory for a few minutes. */
async function getNetwork(): Promise<Network> {
  if (cached && Date.now() - cached.loadedAt < CACHE_MS) return cached
  const db = getDb()
  const [stopRows, routeRows, directionRows, sequence] = await Promise.all([
    db.select().from(stops).where(eq(stops.active, true)),
    db.select().from(routes).where(eq(routes.active, true)),
    db.select({ routeNumber: routeDirections.routeNumber, direction: routeDirections.direction, headsign: routeDirections.headsign }).from(routeDirections),
    db
      .select({ routeNumber: routeStops.routeNumber, direction: routeStops.direction, stopId: routeStops.stopId })
      .from(routeStops)
      .orderBy(asc(routeStops.routeNumber), asc(routeStops.direction), asc(routeStops.sequence)),
  ])
  const stopList: Stop[] = stopRows.map((s) => ({ id: s.id, name: s.name, street: s.street, lat: s.lat, lng: s.lng, norm: normalize(s.name) }))
  const byId = new Map(stopList.map((s) => [s.id, s]))
  const routeByNumber = new Map(routeRows.map((r) => [r.number, r]))

  const directions = new Map<string, Direction>()
  for (const d of directionRows) {
    const route = routeByNumber.get(d.routeNumber)
    if (!route) continue
    const headway = route.headwayMinMinutes && route.headwayMaxMinutes ? (route.headwayMinMinutes + route.headwayMaxMinutes) / 2 : null
    directions.set(`${d.routeNumber}.${d.direction}`, {
      route: d.routeNumber,
      direction: d.direction,
      headsign: d.headsign,
      color: route.color,
      fareVnd: route.fareVnd,
      waitMin: headway ? Math.min(MAX_WAIT_MIN, headway / 2) : DEFAULT_WAIT_MIN,
      stops: [],
      km: [],
    })
  }
  for (const row of sequence) {
    const d = directions.get(`${row.routeNumber}.${row.direction}`)
    const stop = byId.get(row.stopId)
    if (!d || !stop) continue
    const previous = d.stops.at(-1)
    d.km.push(previous ? d.km.at(-1)! + meters(previous.lat, previous.lng, stop.lat, stop.lng) / 1000 : 0)
    d.stops.push(stop)
  }

  const used = new Set<Stop>()
  for (const d of directions.values()) for (const s of d.stops) used.add(s)
  const grid = new Map<string, Stop[]>()
  for (const s of used) {
    const key = cellOf(s.lat, s.lng)
    const cell = grid.get(key)
    if (cell) cell.push(s)
    else grid.set(key, [s])
  }
  const usable = [...directions.values()].filter((d) => d.stops.length >= 2)
  cached = { stops: [...used], directions: usable, grid, boardable: new Set(usable.flatMap((d) => d.stops.slice(0, -1))), loadedAt: Date.now() }
  return cached
}

function near(network: Network, lat: number, lng: number, radius: number) {
  const reach = Math.ceil(radius / (CELL * 111_000 * 0.98)) // cells are narrowest east–west
  const cLat = Math.floor(lat / CELL)
  const cLng = Math.floor(lng / CELL)
  const found = new Map<Stop, number>()
  for (let a = -reach; a <= reach; a++) {
    for (let b = -reach; b <= reach; b++) {
      for (const s of network.grid.get(`${cLat + a}:${cLng + b}`) ?? []) {
        const m = meters(lat, lng, s.lat, s.lng)
        if (m <= radius) found.set(s, m)
      }
    }
  }
  return found
}

// ------------------------------------------------------------------ places

const ABBREVIATIONS: [RegExp, string][] = [
  [/\bdh\b/g, 'dai hoc'],
  [/\bbv\b/g, 'benh vien'],
  [/\bbx\b/g, 'ben xe'],
  [/\bktx\b/g, 'ky tuc xa'],
  [/\bkcn\b/g, 'khu cong nghiep'],
  [/\bthpt\b/g, 'trung hoc pho thong'],
  [/\bubnd\b/g, 'uy ban nhan dan'],
  [/\btp\b/g, 'thanh pho'],
  // Names people use that no stop carries.
  [/\bga (sai gon|xe lua)\b/g, 'ga hoa hung'],
  [/^san bay$/, 'san bay tan son nhat'],
]

/** Words that say what kind of place it is; a stop name may leave them out ("Bến Thành" for "chợ Bến Thành"). */
const GENERIC = new Set(['tram', 'cho', 'ben', 'xe', 'buyt', 'duong', 'nga', 'tu', 'ba', 'khu', 'truong'])

function queryTokens(text: string) {
  let norm = normalize(text)
  for (const [pattern, full] of ABBREVIATIONS) norm = norm.replace(pattern, full)
  return norm.split(' ').filter(Boolean)
}

/**
 * Places whose stop name contains the words typed. Stops that share a name and stand
 * within 600 m of each other (the two sides of a road, a bus station's bays) are one place.
 */
export async function searchPlaces(query: string, around?: LatLng, limit = 8): Promise<Place[]> {
  const tokens = queryTokens(query)
  if (tokens.length === 0) return []
  const network = await getNetwork()
  const whole = tokens.join(' ')

  const match = (required: string[]) => network.stops.filter((s) => required.every((t) => ` ${s.norm} `.includes(` ${t}`)))
  let hits = match(tokens)
  // "chợ Bến Thành": retry without the generic word when the full phrase names no stop.
  const specific = tokens.filter((t) => !GENERIC.has(t))
  if (hits.length === 0 && specific.length > 0 && specific.length < tokens.length) hits = match(specific)
  if (hits.length === 0) return []

  const clusters: { name: string; norm: string; members: Stop[] }[] = []
  for (const s of hits) {
    const cluster = clusters.find((c) => c.norm === s.norm && meters(c.members[0].lat, c.members[0].lng, s.lat, s.lng) <= 600)
    if (cluster) cluster.members.push(s)
    else clusters.push({ name: s.name, norm: s.norm, members: [s] })
  }
  const places = clusters.map((c) => {
    const lat = c.members.reduce((sum, s) => sum + s.lat, 0) / c.members.length
    const lng = c.members.reduce((sum, s) => sum + s.lng, 0) / c.members.length
    const rank = c.norm === whole ? 0 : c.norm.startsWith(whole) ? 1 : c.norm.includes(whole) ? 2 : 3
    const away = around ? meters(around[0], around[1], lat, lng) : 0
    return { place: { name: c.name, detail: c.members.find((s) => s.street)?.street ?? null, position: [lat, lng] as LatLng }, rank, away, size: c.members.length }
  })
  places.sort((a, b) => a.rank - b.rank || b.size - a.size || a.away - b.away || a.place.name.length - b.place.name.length)
  return places.slice(0, limit).map((p) => p.place)
}

// ------------------------------------------------------------------ planning

const walkMin = (m: number) => (m * WALK_DETOUR) / WALK_M_PER_MIN
const rideMin = (d: Direction, i: number, j: number) => ((d.km[j] - d.km[i]) / RIDE_KMH) * 60

const toPlanStop = (s: Stop): PlanStop => ({ id: s.id, name: s.name, street: s.street, position: [s.lat, s.lng] })

function leg(d: Direction, i: number, j: number): PlanLeg {
  return {
    route: d.route,
    direction: d.direction,
    headsign: d.headsign,
    color: d.color,
    from: toPlanStop(d.stops[i]),
    to: toPlanStop(d.stops[j]),
    stopCount: j - i,
    rideMinutes: Math.max(1, Math.round(rideMin(d, i, j))),
    waitMinutes: Math.round(d.waitMin),
    fareVnd: d.fareVnd,
    path: d.stops.slice(i, j + 1).map((s) => [s.lat, s.lng] as LatLng),
  }
}

type Candidate = { cost: number; legs: PlanLeg[]; walk: [number, number, number] }

function option(c: Candidate): PlanOption {
  const walkMinutes = Math.round(walkMin(c.walk[0] + c.walk[1] + c.walk[2]))
  const total = walkMinutes + c.legs.reduce((sum, l) => sum + l.rideMinutes + l.waitMinutes, 0)
  const fares = c.legs.map((l) => l.fareVnd)
  return {
    id: c.legs.map((l) => `${l.route}.${l.direction}.${l.from.id}.${l.to.id}`).join('+'),
    legs: c.legs,
    walkMeters: [Math.round(c.walk[0]), Math.round(c.walk[1]), Math.round(c.walk[2])],
    walkMinutes,
    totalMinutes: total,
    fareVnd: fares.every((f): f is number => f != null) ? fares.reduce((a, b) => a + b, 0) : null,
  }
}

export async function planTrip(from: Place, to: Place): Promise<PlanResult> {
  const network = await getNetwork()
  const straight = meters(from.position[0], from.position[1], to.position[0], to.position[1])
  const walkOnlyMinutes = straight <= WALK_ONLY_M ? Math.max(1, Math.round(walkMin(straight))) : null
  const base = { from, to, walkOnlyMinutes }

  // Stops within walking distance of each end; look wider when nothing is close.
  let origin = near(network, from.position[0], from.position[1], MAX_WALK_M)
  if (origin.size === 0) origin = near(network, from.position[0], from.position[1], WIDE_WALK_M)
  let goal = near(network, to.position[0], to.position[1], MAX_WALK_M)
  if (goal.size === 0) goal = near(network, to.position[0], to.position[1], WIDE_WALK_M)
  if (origin.size === 0) return { ...base, options: [], message: `Không có trạm xe buýt nào trong ${WIDE_WALK_M / 1000} km quanh điểm đi.` }
  if (goal.size === 0) return { ...base, options: [], message: `Không có trạm xe buýt nào trong ${WIDE_WALK_M / 1000} km quanh điểm đến.` }

  // Best option per set of routes, so the list shows different buses rather than one bus from different stops.
  const best = new Map<string, Candidate>()
  const keep = (key: string, c: Candidate) => {
    const current = best.get(key)
    if (!current || c.cost < current.cost) best.set(key, c)
  }

  /** For a transfer: the cheapest way to be at stop k of direction d having walked from the origin and ridden. */
  type Reach = { d: Direction; board: number; k: number; cost: number; walk: number }
  const reaches: Reach[] = []
  /** For a transfer: the cheapest way to finish from stop k of direction d. */
  type Finish = { d: Direction; k: number; alight: number; cost: number; walk: number }
  const finishAt = new Map<Stop, Finish[]>()

  for (const d of network.directions) {
    const boards: { i: number; walk: number }[] = []
    const alights: { j: number; walk: number }[] = []
    d.stops.forEach((s, index) => {
      const o = origin.get(s)
      if (o !== undefined && index < d.stops.length - 1) boards.push({ i: index, walk: o })
      const g = goal.get(s)
      if (g !== undefined && index > 0) alights.push({ j: index, walk: g })
    })

    // One bus.
    let direct: Candidate | null = null
    for (const b of boards) {
      for (const a of alights) {
        if (a.j <= b.i) continue
        const cost = walkMin(b.walk) + d.waitMin + rideMin(d, b.i, a.j) + walkMin(a.walk)
        if (!direct || cost < direct.cost) direct = { cost, legs: [leg(d, b.i, a.j)], walk: [b.walk, 0, a.walk] }
      }
    }
    if (direct) keep(d.route, direct)

    if (boards.length) {
      for (let k = boards[0].i + 1; k < d.stops.length; k++) {
        let pick: Reach | null = null
        for (const b of boards) {
          if (b.i >= k) break
          const cost = walkMin(b.walk) + d.waitMin + rideMin(d, b.i, k)
          if (!pick || cost < pick.cost) pick = { d, board: b.i, k, cost, walk: b.walk }
        }
        if (pick) reaches.push(pick)
      }
    }
    if (alights.length) {
      const last = alights.at(-1)!.j
      for (let k = 0; k < last; k++) {
        let pick: Finish | null = null
        for (const a of alights) {
          if (a.j <= k) continue
          const cost = d.waitMin + rideMin(d, k, a.j) + walkMin(a.walk)
          if (!pick || cost < pick.cost) pick = { d, k, alight: a.j, cost, walk: a.walk }
        }
        if (!pick) continue
        const list = finishAt.get(d.stops[k])
        if (list) list.push(pick)
        else finishAt.set(d.stops[k], [pick])
      }
    }
  }

  // Two buses: get off the first where a second one, boarding within a short walk, finishes the trip.
  for (const r of reaches) {
    const stop = r.d.stops[r.k]
    for (const [other, gap] of near(network, stop.lat, stop.lng, TRANSFER_WALK_M)) {
      for (const f of finishAt.get(other) ?? []) {
        if (f.d.route === r.d.route) continue
        const cost = r.cost + walkMin(gap) + TRANSFER_PENALTY_MIN + f.cost
        const key = `${r.d.route}>${f.d.route}`
        const current = best.get(key)
        if (current && current.cost <= cost) continue
        best.set(key, { cost, legs: [leg(r.d, r.board, r.k), leg(f.d, f.k, f.alight)], walk: [r.walk, gap, f.walk] })
      }
    }
  }

  const ranked = [...best.values()].sort((a, b) => a.cost - b.cost)
  if (ranked.length === 0) {
    return { ...base, options: [], message: 'Chưa tìm được lộ trình đi một hoặc hai tuyến xe buýt giữa hai điểm này.' }
  }
  const fastest = ranked[0].cost
  const directRoutes = new Set(ranked.filter((c) => c.legs.length === 1).map((c) => c.legs[0].route))
  const options = ranked
    // Leave out detours, and two-bus trips that only add a bus to a direct one.
    .filter((c) => c.cost <= fastest * 1.6 + 10)
    .filter((c) => c.legs.length === 1 || !c.legs.some((l) => directRoutes.has(l.route)) || c.cost < fastest)
    // At most two of the options change buses when one bus already does the trip.
    .filter((c, _, list) => c.legs.length === 1 || directRoutes.size === 0 || list.filter((x) => x.legs.length > 1).indexOf(c) < 2)
    .slice(0, MAX_OPTIONS)
    .map(option)
    // Listed by the time shown; on a tie the trip with fewer buses comes first.
    .sort((a, b) => a.totalMinutes - b.totalMinutes || a.legs.length - b.legs.length)
  return { ...base, options }
}
