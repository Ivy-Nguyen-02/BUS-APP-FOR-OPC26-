import 'server-only'

import { asc, eq, sql } from 'drizzle-orm'
import { getDb } from '@/lib/db'
import { cameras, routeStops, stops, vehicles } from '@/lib/db/schema'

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
      sequence: routeStops.sequence,
    })
    .from(cameras)
    .leftJoin(stops, eq(stops.id, cameras.stopId))
    .leftJoin(vehicles, eq(vehicles.id, cameras.vehicleId))
    .leftJoin(routeStops, eq(routeStops.stopId, cameras.stopId))
    // Stations in the order a bus passes them, then stops that are on no route.
    .orderBy(asc(cameras.kind), sql`${routeStops.sequence} asc nulls last`, asc(cameras.id))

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
