import 'server-only'

import { asc, eq } from 'drizzle-orm'
import type { BusRoute } from '@/lib/bus-data'
import { getDb } from '@/lib/db'
import { routeStops, routes, stops } from '@/lib/db/schema'

type RouteRow = typeof routes.$inferSelect

export function formatRoute(row: RouteRow): BusRoute {
  return {
    number: row.number,
    name: row.name,
    hours: `${row.firstDeparture} – ${row.lastDeparture}`,
    frequency: `${row.headwayMinMinutes}–${row.headwayMaxMinutes} phút/chuyến`,
    fare: `${row.fareVnd.toLocaleString('vi-VN')}đ`,
    operator: row.operator,
  }
}

/** All routes, ordered by route number (08, 10, 19, …, 150). */
export async function getRoutes(): Promise<BusRoute[]> {
  const rows = await getDb().select().from(routes)
  return rows
    .sort((a, b) => a.number.localeCompare(b.number, 'vi', { numeric: true }))
    .map(formatRoute)
}

export async function getRouteStops(routeNumber: string) {
  return getDb()
    .select({ id: stops.id, name: stops.name, street: stops.street, lat: stops.lat, lng: stops.lng, sequence: routeStops.sequence })
    .from(routeStops)
    .innerJoin(stops, eq(stops.id, routeStops.stopId))
    .where(eq(routeStops.routeNumber, routeNumber))
    .orderBy(asc(routeStops.sequence))
}
