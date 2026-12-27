import 'server-only'

import { asc, eq } from 'drizzle-orm'
import type { LatLng } from '@/lib/bus-data'
import { getDb } from '@/lib/db'
import { routeDirections, routeStops, routes, stops } from '@/lib/db/schema'
import { normalize } from '@/lib/place-names'
import type { BoxStop, MapBox, NearStop, Place, PlanLeg, PlanOption, PlanResult, PlanStop } from '@/lib/plan-types'
import { expand, findAddress, findKind, findNamed, findStreets, rankName, splitArea, type Hit } from './places'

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

/** Words that say what kind of place it is; a stop name may leave them out ("Bến Thành" for "chợ Bến Thành"). */
const GENERIC = new Set(['tram', 'cho', 'ben', 'xe', 'buyt', 'duong', 'nga', 'tu', 'ba', 'khu', 'truong'])

/** Stops whose name contains the words. Those that share a name and stand within 600 m of each other (the two sides of a road, a bus station's bays) are one place. */
function findStops(network: Network, whole: string, spoken: boolean): Hit[] {
  const tokens = whole.split(' ')
  const clusters: { norm: string; rank: number; members: Stop[] }[] = []
  for (const s of network.stops) {
    const rank = rankName(s.norm, whole, tokens, spoken)
    if (rank === null) continue
    const cluster = clusters.find((c) => c.norm === s.norm && meters(c.members[0].lat, c.members[0].lng, s.lat, s.lng) <= 600)
    if (cluster) cluster.members.push(s)
    else clusters.push({ norm: s.norm, rank, members: [s] })
  }
  return clusters.map(({ rank, members }) => {
    const lat = members.reduce((sum, s) => sum + s.lat, 0) / members.length
    const lng = members.reduce((sum, s) => sum + s.lng, 0) / members.length
    return { place: { name: members[0].name, detail: members.find((s) => s.street)?.street ?? null, position: [lat, lng], kind: STOP }, rank, weight: Math.min(members.length, 8) * 0.4 }
  })
}

type SearchOptions = {
  limit?: number
  /** Said rather than typed: then the words are whole. */
  spoken?: boolean
  /** False for words that may not have been meant for the app: then only a name that is all there will do. */
  sure?: boolean
}

/** Kilometres a better answer is worth going farther for, by rank: "vincom" is the one near the rider, not the one called just that in the next province. */
const RANK_KM = [0, 4, 15, 40]
const STOP = 'Trạm xe buýt'

/**
 * What a rider may be looking for: an address, a street, a place by name or of a kind ("chùa gần đây"), or a stop.
 * Each comes with the closest stop.
 */
export async function searchPlaces(query: string, around?: LatLng, { limit = 8, spoken = false, sure = true }: SearchOptions = {}): Promise<Place[]> {
  const typed = expand(normalize(query))
  if (!typed) return []
  const network = await getNetwork()

  const byName = async (text: string, from: LatLng | undefined) => {
    const [named, streets] = await Promise.all([findNamed(text, spoken), sure ? findStreets(text, from) : []])
    const stopHits = findStops(network, text, spoken)
    // A stop is named after the place it serves the way people call it: "Nhà thờ Đức Bà" is the cathedral, not another church whose name begins so.
    const servedBy = new Map<Hit, Hit>()
    for (const h of stopHits) {
      const served = named.find((n) => n.rank <= h.rank + 1 && meters(n.place.position[0], n.place.position[1], h.place.position[0], h.place.position[1]) < 300)
      if (!served) continue
      servedBy.set(h, served)
      served.rank = Math.min(served.rank, h.rank)
    }
    const all = [...named, ...streets, ...stopHits]
    const best = Math.min(...all.map((h) => h.rank))
    const hits = all.filter((h) => (sure ? h.rank < 3 || best > 2 : h.rank <= 1))
    const cost = new Map(hits.map((h) => [h, (from ? meters(from[0], from[1], h.place.position[0], h.place.position[1]) / 1000 : 0) + RANK_KM[h.rank] * (from ? 1 : 100) - h.weight]))
    // The stop itself comes right after the place.
    for (const [stop, place] of servedBy) if (cost.has(stop) && cost.has(place)) cost.set(stop, Math.max(cost.get(stop)!, cost.get(place)! + 0.01))
    return hits.sort((a, b) => cost.get(a)! - cost.get(b)! || a.place.name.length - b.place.name.length)
  }

  const kind = sure && around ? await findKind(typed, around, limit) : null
  const found: Place[] = kind ?? (await findAddress(query, around, sure)) ?? []
  // Next to an address, names that only share some words are noise.
  if (!kind && !(found.length > 0 && found[0].kind !== 'Đường')) {
    let hits = await byName(typed, around)
    // "chùa quận 5", "Vincom Gò Vấp": the name without the area, near the middle of it.
    const area = splitArea(typed)
    if (sure && area.rest !== typed && !hits.some((h) => h.rank <= 2)) {
      const from = area.around ?? around
      const there = from ? await findKind(area.rest, from, limit, false) : null
      if (there) return withStops(network, there)
      hits = [...(await byName(area.rest, from)), ...hits]
    }
    // "chợ Bến Thành": retry without the generic word when the full phrase names nothing.
    const specific = typed.split(' ').filter((t) => !GENERIC.has(t)).join(' ')
    if (sure && hits.length === 0 && found.length === 0 && specific && specific !== typed) hits = await byName(specific, around)
    for (const { place } of hits) {
      if (found.length >= limit) break
      // A stop named after the place it is at, or the same place under two kinds.
      if (!found.some((f) => normalize(f.name) === normalize(place.name) && meters(f.position[0], f.position[1], place.position[0], place.position[1]) < 600)) found.push(place)
    }
  }
  const places = withStops(network, found.slice(0, limit))
  // "Vincom" said aloud leads to one of many: the rider has to hear which.
  const first = places[0]
  if (spoken && first && !first.note && !normalize(first.name).split(' ').every((word) => ` ${typed} `.includes(` ${word} `))) first.note = `Mình dẫn bạn tới ${first.name.split(',')[0]} nhé.`
  return places
}

/** Adds the closest stop to each place. */
function withStops(network: Network, places: Place[]): Place[] {
  return places.map((place) => {
    let best: { name: string; meters: number } | undefined
    for (const [s, m] of near(network, place.position[0], place.position[1], WIDE_WALK_M)) if (!best || m < best.meters) best = { name: s.name, meters: m }
    return best && place.kind !== STOP ? { ...place, stop: { name: best.name, meters: Math.round(best.meters) } } : place
  })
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
  // The two sides of a road are one stop to a rider.
  const around = await nearestStops(to.position[0], to.position[1], 12, WIDE_WALK_M)
  const stopsNearby = around.filter((s, i) => around.findIndex((o) => o.name === s.name) === i).slice(0, 3)
  const base = { from, to, walkOnlyMinutes, stopsNearby }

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
