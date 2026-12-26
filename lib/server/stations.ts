import 'server-only'

import { and, asc, eq, inArray } from 'drizzle-orm'
import { getDb } from '@/lib/db'
import { routeDirections, routeStops, routes, stops } from '@/lib/db/schema'
import type { StationData, StationLine } from '@/lib/live-arrivals'

/** A hub can have dozens of routes; the board and the phone show the first few by route number. */
const MAX_LINES = 12

/** Stops and routes change only when the bus data is imported again. */
const KEEP_MS = 5 * 60_000
const KEPT_STATIONS = 200
const kept = new Map<string, { at: number; station: Promise<StationData | null> }>()

/** A stop with every route direction that calls there (and continues past it), for the station board. */
export async function getStationData(stopId: string, maxLines = MAX_LINES): Promise<StationData | null> {
  const now = Date.now()
  let entry = kept.get(stopId)
  if (!entry || now - entry.at > KEEP_MS) {
    const station = loadStation(stopId)
    entry = { at: now, station }
    kept.delete(stopId)
    kept.set(stopId, entry)
    if (kept.size > KEPT_STATIONS) kept.delete(kept.keys().next().value!)
    // Neither failures nor made-up ids are worth keeping.
    const drop = () => kept.get(stopId)?.station === station && kept.delete(stopId)
    station.then((found) => found ?? drop(), drop)
  }
  const station = await entry.station
  return station && { ...station, lines: station.lines.slice(0, maxLines) }
}

async function loadStation(stopId: string): Promise<StationData | null> {
  const db = getDb()
  const [stop] = await db.select().from(stops).where(eq(stops.id, stopId)).limit(1)
  if (!stop) return null

  const calls = await db
    .selectDistinct({ route: routeStops.routeNumber, direction: routeStops.direction, color: routes.color })
    .from(routeStops)
    .innerJoin(routes, eq(routes.number, routeStops.routeNumber))
    .where(and(eq(routeStops.stopId, stopId), eq(routes.active, true)))
  if (calls.length === 0) return { id: stop.id, name: stop.name, street: stop.street, position: [stop.lat, stop.lng], lines: [] }
  calls.sort((a, b) => a.route.localeCompare(b.route, 'vi', { numeric: true }) || a.direction - b.direction)

  const numbers = [...new Set(calls.map((c) => c.route))]
  const [directions, allStops] = await Promise.all([
    db.select().from(routeDirections).where(inArray(routeDirections.routeNumber, numbers)),
    db
      .select({ route: routeStops.routeNumber, direction: routeStops.direction, id: stops.id, name: stops.name, lat: stops.lat, lng: stops.lng })
      .from(routeStops)
      .innerJoin(stops, eq(stops.id, routeStops.stopId))
      .where(inArray(routeStops.routeNumber, numbers))
      .orderBy(asc(routeStops.sequence)),
  ])

  const key = (route: string, direction: number) => `${route}.${direction}`
  const byDirection = new Map(directions.map((d) => [key(d.routeNumber, d.direction), d]))
  const stopsOf = new Map<string, StationLine['stops']>()
  for (const s of allStops) {
    const list = stopsOf.get(key(s.route, s.direction)) ?? []
    list.push({ id: s.id, name: s.name, position: [s.lat, s.lng] })
    stopsOf.set(key(s.route, s.direction), list)
  }

  const lines = calls.flatMap((call): StationLine[] => {
    const direction = byDirection.get(key(call.route, call.direction))
    const lineStops = stopsOf.get(key(call.route, call.direction)) ?? []
    // Nobody boards at the last stop of a direction, so that direction is not an arrival here.
    const at = lineStops.findIndex((s) => s.id === stopId)
    if (!direction || lineStops.length < 2 || at === -1 || at === lineStops.length - 1) return []
    return [{ route: call.route, direction: call.direction, headsign: direction.headsign, color: call.color ?? undefined, stops: lineStops, shape: direction.shape }]
  })
  return { id: stop.id, name: stop.name, street: stop.street, position: [stop.lat, stop.lng], lines }
}

export async function stopsExist(ids: string[]) {
  if (ids.length === 0) return true
  const rows = await getDb().select({ id: stops.id }).from(stops).where(inArray(stops.id, ids))
  return rows.length === new Set(ids).size
}
