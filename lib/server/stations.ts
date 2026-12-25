import 'server-only'

import { and, asc, eq, inArray } from 'drizzle-orm'
import { getDb } from '@/lib/db'
import { routeDirections, routeStops, routes, stops } from '@/lib/db/schema'
import type { StationData, StationLine } from '@/lib/live-arrivals'

/** A hub can have dozens of routes; the board and the phone show the first few by route number. */
const MAX_LINES = 12

/** A stop with every route direction that calls there (and continues past it), for the station board. */
export async function getStationData(stopId: string, maxLines = MAX_LINES): Promise<StationData | null> {
  const db = getDb()
  const [stop] = await db.select().from(stops).where(eq(stops.id, stopId)).limit(1)
  if (!stop) return null

  const calls = await db
    .selectDistinct({ routeNumber: routeStops.routeNumber, direction: routeStops.direction })
    .from(routeStops)
    .innerJoin(routes, eq(routes.number, routeStops.routeNumber))
    .where(and(eq(routeStops.stopId, stopId), eq(routes.active, true)))
  calls.sort((a, b) => a.routeNumber.localeCompare(b.routeNumber, 'vi', { numeric: true }) || a.direction - b.direction)

  const lines: StationLine[] = []
  for (const call of calls) {
    if (lines.length >= maxLines) break
    const [[direction], [route], lineStops] = await Promise.all([
      db
        .select()
        .from(routeDirections)
        .where(and(eq(routeDirections.routeNumber, call.routeNumber), eq(routeDirections.direction, call.direction)))
        .limit(1),
      db.select({ color: routes.color }).from(routes).where(eq(routes.number, call.routeNumber)).limit(1),
      db
        .select({ id: stops.id, name: stops.name, lat: stops.lat, lng: stops.lng })
        .from(routeStops)
        .innerJoin(stops, eq(stops.id, routeStops.stopId))
        .where(and(eq(routeStops.routeNumber, call.routeNumber), eq(routeStops.direction, call.direction)))
        .orderBy(asc(routeStops.sequence)),
    ])
    // Nobody boards at the last stop of a direction, so that direction is not an arrival here.
    const at = lineStops.findIndex((s) => s.id === stopId)
    if (!direction || lineStops.length < 2 || at === -1 || at === lineStops.length - 1) continue
    lines.push({
      route: call.routeNumber,
      direction: call.direction,
      headsign: direction.headsign,
      color: route?.color ?? undefined,
      stops: lineStops.map((s) => ({ id: s.id, name: s.name, position: [s.lat, s.lng] })),
      shape: direction.shape,
    })
  }

  return { id: stop.id, name: stop.name, street: stop.street, position: [stop.lat, stop.lng], lines }
}

export async function stopsExist(ids: string[]) {
  if (ids.length === 0) return true
  const rows = await getDb().select({ id: stops.id }).from(stops).where(inArray(stops.id, ids))
  return rows.length === new Set(ids).size
}
