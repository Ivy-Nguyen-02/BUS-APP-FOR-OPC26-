import 'server-only'

import { and, asc, count, eq } from 'drizzle-orm'
import type { BusRoute } from '@/lib/bus-data'
import { getDb } from '@/lib/db'
import { routeDirections, routeStops, routes, stops, type LatLngTuple } from '@/lib/db/schema'

type RouteRow = typeof routes.$inferSelect

const UNKNOWN = 'Chưa có dữ liệu'

export function formatRoute(row: RouteRow): BusRoute {
  return {
    number: row.number,
    name: row.name,
    hours: row.firstDeparture && row.lastDeparture ? `${row.firstDeparture} – ${row.lastDeparture}` : UNKNOWN,
    frequency:
      row.headwayMinMinutes && row.headwayMaxMinutes
        ? row.headwayMinMinutes === row.headwayMaxMinutes
          ? `${row.headwayMinMinutes} phút/chuyến`
          : `${row.headwayMinMinutes}–${row.headwayMaxMinutes} phút/chuyến`
        : UNKNOWN,
    fare: row.fareVnd != null ? `${row.fareVnd.toLocaleString('vi-VN')}đ` : UNKNOWN,
    operator: row.operator ?? UNKNOWN,
    color: row.color ?? undefined,
  }
}

/** Active routes, ordered by route number (08, 13, 30, …, 148). */
export async function getRoutes(): Promise<BusRoute[]> {
  const rows = await getDb().select().from(routes).where(eq(routes.active, true))
  return rows.sort((a, b) => a.number.localeCompare(b.number, 'vi', { numeric: true })).map(formatRoute)
}

/** Size of the network in the database, for the landing page. */
export async function getNetworkStats() {
  const db = getDb()
  const [[r], [s]] = await Promise.all([
    db.select({ n: count() }).from(routes).where(eq(routes.active, true)),
    db.select({ n: count() }).from(stops).where(eq(stops.active, true)),
  ])
  return { routes: r?.n ?? 0, stops: s?.n ?? 0 }
}

export type RouteStop = { id: string; name: string; street: string | null; lat: number; lng: number; sequence: number }
export type RouteTimetable = { days: string[]; departures: string[] }
export type RouteDirection = {
  direction: number
  headsign: string
  shape: LatLngTuple[] | null
  /** Every departure from the first stop, per group of weekdays (T2…CN). */
  timetables: RouteTimetable[] | null
  stops: RouteStop[]
}

/** Ordered stops of one direction (0 = lượt đi, 1 = lượt về). */
export async function getRouteStops(routeNumber: string, direction = 0): Promise<RouteStop[]> {
  return getDb()
    .select({ id: stops.id, name: stops.name, street: stops.street, lat: stops.lat, lng: stops.lng, sequence: routeStops.sequence })
    .from(routeStops)
    .innerJoin(stops, eq(stops.id, routeStops.stopId))
    .where(and(eq(routeStops.routeNumber, routeNumber), eq(routeStops.direction, direction)))
    .orderBy(asc(routeStops.sequence))
}

/** Both directions of a route with their stops and road geometry. */
export async function getRouteDirections(routeNumber: string): Promise<RouteDirection[]> {
  const dirs = await getDb()
    .select()
    .from(routeDirections)
    .where(eq(routeDirections.routeNumber, routeNumber))
    .orderBy(asc(routeDirections.direction))
  return Promise.all(
    dirs.map(async (d) => ({ direction: d.direction, headsign: d.headsign, shape: d.shape, timetables: d.timetables, stops: await getRouteStops(routeNumber, d.direction) })),
  )
}
