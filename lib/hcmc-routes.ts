import type { LatLng } from './bus-data'
import { normalizeSearch } from './utils'

/* ------------------------------------------------------------------ *
 * Real route network for HCMC routes 8, 50, 52.
 * Source: lib/route-data/hcmc-routes-08-50-52.json, built from OpenStreetMap
 * (© OpenStreetMap contributors, ODbL). Loaded lazily: it is ~140 KB.
 * ------------------------------------------------------------------ */

type RawStop = { osmId: number; name: string; position: LatLng; amenities?: string[]; alongMeters: number }
type RawDirection = {
  osmRelation: number
  name: string
  from: string
  to: string
  interval?: string
  lengthKm: number
  stops: RawStop[]
  path: LatLng[]
}
type RawRoute = { ref: string; operator: string; hours: string; fare: string | null; directions: RawDirection[] }
type RawData = { source: string; license: string; fetchedAt: string; routes: RawRoute[] }

export type RouteDirection = RawDirection & {
  key: string
  routeRef: string
  /** Cumulative distance along `path` for each path point. */
  pathAlong: number[]
}

export type NetRoute = {
  ref: string
  /** Two-digit display number, e.g. "08". */
  display: string
  operator: string
  hours: string
  fare: string
  fareVnd: number
  headway: { min: number; max: number } | null
  directions: RouteDirection[]
}

export type StopService = { direction: RouteDirection; index: number }

export type NetStop = {
  osmId: number
  name: string
  position: LatLng
  amenities: string[]
  services: StopService[]
}

/** Stops sharing a name (both sides of the street, several routes) grouped for search. */
export type Place = { key: string; name: string; stops: NetStop[]; routeRefs: string[] }

export type RouteNetwork = {
  routes: NetRoute[]
  stops: NetStop[]
  places: Place[]
  attribution: string
}

export function distanceMeters(a: LatLng, b: LatLng) {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export const displayRef = (ref: string) => ref.padStart(2, '0')

function parseFare(raw: string | null) {
  const vnd = raw ? Number(raw.replace(/\D/g, '')) : 0
  return { vnd, label: vnd ? `${vnd.toLocaleString('vi-VN')}đ` : 'Chưa rõ' }
}

function parseHeadway(raw?: string) {
  const m = raw?.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/)
  if (!m) return null
  return { min: Number(m[1]) * 60 + Number(m[2]), max: Number(m[3]) * 60 + Number(m[4]) }
}

export function formatHeadway(h: NetRoute['headway']) {
  return h ? `${h.min}–${h.max} phút/chuyến` : 'Chưa rõ tần suất'
}

export function formatHours(hours: string) {
  return hours.replace(/^Mo-Su\s*/, '').replace('-', ' – ')
}

const PLACE_ALIASES: [string, RegExp][] = [
  ['Bến Thành (Bến xe buýt Sài Gòn)', /ben xe buyt sai gon/],
  ['Đại học Quốc gia (Bến xe buýt Khu A)', /^ben xe buyt khu a/],
  ['Bến xe Quận 8', /^ben xe buyt quan 8$/],
]

function buildNetwork(raw: RawData): RouteNetwork {
  const stopById = new Map<number, NetStop>()
  const routes: NetRoute[] = raw.routes.map((r) => {
    const fare = parseFare(r.fare)
    const directions = r.directions.map((d, i): RouteDirection => {
      const pathAlong = [0]
      for (let k = 1; k < d.path.length; k++) pathAlong[k] = pathAlong[k - 1] + distanceMeters(d.path[k - 1], d.path[k])
      return { ...d, key: `${r.ref}-${i}`, routeRef: r.ref, pathAlong }
    })
    const headway = parseHeadway(r.directions.find((d) => d.interval)?.interval)
    return { ref: r.ref, display: displayRef(r.ref), operator: r.operator, hours: r.hours, fare: fare.label, fareVnd: fare.vnd, headway, directions }
  })
  for (const route of routes) {
    for (const direction of route.directions) {
      direction.stops.forEach((s, index) => {
        let stop = stopById.get(s.osmId)
        if (!stop) {
          stop = { osmId: s.osmId, name: s.name, position: s.position, amenities: s.amenities ?? [], services: [] }
          stopById.set(s.osmId, stop)
        }
        stop.services.push({ direction, index })
      })
    }
  }
  const stops = [...stopById.values()]
  const placeMap = new Map<string, Place>()
  for (const stop of stops) {
    const key = normalizeSearch(stop.name)
    const place = placeMap.get(key) ?? { key, name: stop.name, stops: [], routeRefs: [] }
    place.stops.push(stop)
    for (const s of stop.services) if (!place.routeRefs.includes(s.direction.routeRef)) place.routeRefs.push(s.direction.routeRef)
    placeMap.set(key, place)
  }
  // Everyday names for terminals whose official stop names differ (e.g. "Bến Thành").
  for (const [alias, pattern] of PLACE_ALIASES) {
    const matched = stops.filter((s) => pattern.test(normalizeSearch(s.name)))
    if (!matched.length) continue
    const routeRefs = [...new Set(matched.flatMap((s) => s.services.map((x) => x.direction.routeRef)))]
    placeMap.set(`alias:${alias}`, { key: normalizeSearch(alias), name: alias, stops: matched, routeRefs })
  }
  return {
    routes,
    stops,
    places: [...placeMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    attribution: `Dữ liệu tuyến © OpenStreetMap contributors (${raw.license.split(' — ')[0]})`,
  }
}

let networkPromise: Promise<RouteNetwork> | null = null

export function loadRouteNetwork() {
  networkPromise ??= import('./route-data/hcmc-routes-08-50-52.json').then((m) =>
    buildNetwork((m.default ?? m) as unknown as RawData),
  )
  return networkPromise
}

/* ------------------------------ queries ------------------------------ */

export function nearestStops(net: RouteNetwork, point: LatLng, limit = 6) {
  return net.stops
    .map((stop) => ({ stop, meters: distanceMeters(point, stop.position) }))
    .sort((a, b) => a.meters - b.meters)
    .slice(0, limit)
}

export function searchPlaces(net: RouteNetwork, query: string, limit = 8) {
  const q = normalizeSearch(query)
  if (!q) return []
  const words = q.split(/\s+/)
  return net.places
    .map((place) => {
      const name = place.key
      if (!words.every((w) => name.includes(w))) return null
      const score = name === q ? 0 : name.startsWith(q) ? 1 : name.split(/\s+/).some((t) => t.startsWith(words[0])) ? 2 : 3
      return { place, score }
    })
    .filter((x): x is { place: Place; score: number } => x !== null)
    .sort((a, b) => a.score - b.score || a.place.name.length - b.place.name.length)
    .slice(0, limit)
    .map((x) => x.place)
}

/** Path points of a direction between two of its stops, for drawing one ride on the map. */
export function pathBetween(direction: RouteDirection, fromIndex: number, toIndex: number): LatLng[] {
  const a = direction.stops[fromIndex].alongMeters
  const b = direction.stops[toIndex].alongMeters
  const pts: LatLng[] = [direction.stops[fromIndex].position]
  direction.path.forEach((p, i) => {
    if (direction.pathAlong[i] > a && direction.pathAlong[i] < b) pts.push(p)
  })
  pts.push(direction.stops[toIndex].position)
  return pts
}

/* ---------------------------- trip planner ---------------------------- */

const WALK_M_PER_MIN = 75
const WALK_DETOUR = 1.3 // streets are longer than the straight line
const BUS_KMH = 18 // average city-bus speed incl. stops
const MAX_ACCESS_WALK_M = 1200
const MAX_TRANSFER_WALK_M = 250
const TRANSFER_PENALTY_MIN = 6 // ranking only: riders prefer fewer changes

const walkMin = (meters: number) => Math.round((meters * WALK_DETOUR) / WALK_M_PER_MIN)
const rideMin = (meters: number) => (meters <= 0 ? 0 : Math.max(1, Math.round(meters / ((BUS_KMH * 1000) / 60))))

export type TripEndpoint = { label: string; point: LatLng; stopIds?: number[] }

export type TripLeg = {
  route: NetRoute
  direction: RouteDirection
  fromIndex: number
  toIndex: number
  waitMin: number
  rideMin: number
}

export type TripOption = {
  id: string
  legs: TripLeg[]
  walkStartMin: number
  walkTransferMin: number
  walkEndMin: number
  totalMin: number
  fareVnd: number
}

type Access = Map<number, number> // stop osmId -> walking minutes

function accessFrom(net: RouteNetwork, end: TripEndpoint): Access {
  const access: Access = new Map()
  const exact = new Set(end.stopIds ?? [])
  for (const stop of net.stops) {
    if (exact.has(stop.osmId)) {
      access.set(stop.osmId, 0)
      continue
    }
    const m = distanceMeters(end.point, stop.position)
    if (m <= (exact.size ? 350 : MAX_ACCESS_WALK_M)) access.set(stop.osmId, walkMin(m))
  }
  return access
}

const expectedWait = (route: NetRoute) => (route.headway ? Math.round((route.headway.min + route.headway.max) / 4) : 8)

/**
 * Best trips between two endpoints on the loaded network: direct rides and rides with
 * one transfer (walking up to 250 m between stops). Times are estimates from distance,
 * average bus speed and half the scheduled headway; there is no live arrival data yet.
 */
export function planTrips(net: RouteNetwork, origin: TripEndpoint, dest: TripEndpoint, limit = 3): TripOption[] {
  const start = accessFrom(net, origin)
  const end = accessFrom(net, dest)
  const routeOf = new Map(net.routes.flatMap((r) => r.directions.map((d) => [d.key, r] as const)))
  const ride = (dir: RouteDirection, from: number, to: number) => rideMin(dir.stops[to].alongMeters - dir.stops[from].alongMeters)
  const options: TripOption[] = []

  // ridingAt[dir][k]: cheapest way to be on this direction's bus at stop k, and where it was boarded.
  const ridingAt = new Map<string, Riding[]>()
  for (const route of net.routes) {
    for (const dir of route.directions) {
      const wait = expectedWait(route)
      const boardCost = dir.stops.map((s) => {
        const w = start.get(s.osmId)
        return w === undefined ? Infinity : w + wait
      })
      const riding = scanForward(dir, boardCost)
      ridingAt.set(dir.key, riding)

      let top: TripOption | null = null
      for (let j = 0; j < dir.stops.length; j++) {
        const w = end.get(dir.stops[j].osmId)
        const r = riding[j]
        if (w === undefined || r.board < 0 || r.board === j) continue
        const total = r.cost + w
        if (top && total >= top.totalMin) continue
        top = {
          id: `${dir.key}:${r.board}-${j}`,
          legs: [{ route, direction: dir, fromIndex: r.board, toIndex: j, waitMin: wait, rideMin: ride(dir, r.board, j) }],
          walkStartMin: start.get(dir.stops[r.board].osmId) ?? 0,
          walkTransferMin: 0,
          walkEndMin: w,
          totalMin: total,
          fareVnd: route.fareVnd,
        }
      }
      if (top) options.push(top)
    }
  }

  // One transfer: ride A to stop ka, walk to stop kb of another route B, ride B to j.
  const allDirs = net.routes.flatMap((r) => r.directions)
  for (const a of allDirs) {
    const ridingA = ridingAt.get(a.key)!
    const routeA = routeOf.get(a.key)!
    for (const b of allDirs) {
      if (a.routeRef === b.routeRef) continue
      const routeB = routeOf.get(b.key)!
      const waitB = expectedWait(routeB)
      const via: { aStop: number; walk: number }[] = []
      const boardCost = b.stops.map((sb, kb) => {
        let best = Infinity
        for (let ka = 0; ka < a.stops.length; ka++) {
          const ra = ridingA[ka]
          if (ra.board < 0 || ra.board === ka) continue
          const sa = a.stops[ka]
          const m = sa.osmId === sb.osmId ? 0 : distanceMeters(sa.position, sb.position)
          if (m > MAX_TRANSFER_WALK_M) continue
          const walk = walkMin(m)
          const cost = ra.cost + walk + waitB
          if (cost < best) {
            best = cost
            via[kb] = { aStop: ka, walk }
          }
        }
        return best
      })
      const ridingB = scanForward(b, boardCost)

      let top: TripOption | null = null
      for (let j = 0; j < b.stops.length; j++) {
        const w = end.get(b.stops[j].osmId)
        const r = ridingB[j]
        if (w === undefined || r.board < 0 || r.board === j) continue
        const total = r.cost + w
        if (top && total >= top.totalMin) continue
        const t = via[r.board]
        const boardA = ridingA[t.aStop].board
        top = {
          id: `${a.key}:${boardA}-${t.aStop}>${b.key}:${r.board}-${j}`,
          legs: [
            { route: routeA, direction: a, fromIndex: boardA, toIndex: t.aStop, waitMin: expectedWait(routeA), rideMin: ride(a, boardA, t.aStop) },
            { route: routeB, direction: b, fromIndex: r.board, toIndex: j, waitMin: waitB, rideMin: ride(b, r.board, j) },
          ],
          walkStartMin: start.get(a.stops[boardA].osmId) ?? 0,
          walkTransferMin: t.walk,
          walkEndMin: w,
          totalMin: total,
          fareVnd: routeA.fareVnd + routeB.fareVnd,
        }
      }
      if (top) options.push(top)
    }
  }

  const rank = (o: TripOption) => o.totalMin + (o.legs.length - 1) * TRANSFER_PENALTY_MIN
  const seen = new Set<string>()
  return options
    .sort((x, y) => rank(x) - rank(y))
    .filter((o) => {
      const sig = o.legs.map((l) => l.route.ref).join('>')
      if (seen.has(sig)) return false
      seen.add(sig)
      return true
    })
    .slice(0, limit)
}

type Riding = { cost: number; board: number }

/** Walk along a direction keeping the cheapest "on the bus at stop k" cost, given boarding costs. */
function scanForward(dir: RouteDirection, boardCost: number[]): Riding[] {
  const out: Riding[] = []
  let board = -1
  let base = Infinity
  for (let k = 0; k < dir.stops.length; k++) {
    const viaRun = board >= 0 ? base + rideMin(dir.stops[k].alongMeters - dir.stops[board].alongMeters) : Infinity
    if (boardCost[k] <= viaRun) {
      board = boardCost[k] < Infinity ? k : board
      base = boardCost[k] < Infinity ? boardCost[k] : base
    }
    out[k] = board >= 0 ? { cost: base + rideMin(dir.stops[k].alongMeters - dir.stops[board].alongMeters), board } : { cost: Infinity, board: -1 }
  }
  return out
}

export function walkOnlyMinutes(origin: TripEndpoint, dest: TripEndpoint) {
  return walkMin(distanceMeters(origin.point, dest.point))
}
