import 'server-only'

import { asc, eq, or, sql, isNull } from 'drizzle-orm'
import { getDb } from '@/lib/db'
import { cameras, routeStops, stops, vehicles } from '@/lib/db/schema'
import { DEMO_ROUTE } from '@/lib/db/seed'

export type CameraOption = {
  id: string
  kind: 'bus' | 'station'
  /** Human-readable target, e.g. "Trạm ĐH Bách Khoa" or "Xe 51B-12345 · tuyến 08 · 50 chỗ". */
  label: string
}

/** Registered cameras (never their keys), for the browser camera page. */
export async function listCameras(): Promise<CameraOption[]> {
  const rows = await getDb()
    .select({
      id: cameras.id,
      kind: cameras.kind,
      stopName: stops.name,
      plate: vehicles.plate,
      routeNumber: vehicles.routeNumber,
      seats: vehicles.seats,
      standing: vehicles.standing,
    })
    .from(cameras)
    .leftJoin(stops, eq(stops.id, cameras.stopId))
    .leftJoin(vehicles, eq(vehicles.id, cameras.vehicleId))
    // Hide cameras of stops that were removed from data/bus/.
    .where(or(isNull(cameras.stopId), eq(stops.active, true)))
    // Stations in the order a bus on the demo route passes them (lượt đi first), then the rest.
    .orderBy(
      asc(cameras.kind),
      sql`(select min(${routeStops.direction} * 1000 + ${routeStops.sequence}) from ${routeStops}
           where ${routeStops.stopId} = ${cameras.stopId} and ${routeStops.routeNumber} = ${DEMO_ROUTE}) asc nulls last`,
      asc(cameras.id),
    )

  const seen = new Set<string>()
  return rows.filter((r) => !seen.has(r.id) && seen.add(r.id)).map((r) => ({
    id: r.id,
    kind: r.kind,
    label:
      r.kind === 'station'
        ? `Trạm ${r.stopName ?? r.id}`
        : `Xe ${r.plate ?? r.id} · tuyến ${r.routeNumber} · ${(r.seats ?? 0) + (r.standing ?? 0)} chỗ`,
  }))
}
