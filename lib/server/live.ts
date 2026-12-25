import 'server-only'

import { and, desc, eq, gt, inArray, isNotNull } from 'drizzle-orm'
import { getDb } from '@/lib/db'
import { assistanceRequests, stops, telemetry, vehicles } from '@/lib/db/schema'
import { LIVE_MAX_AGE_SECONDS, type AssistanceRequestView, type LiveSnapshot } from '@/lib/live-types'

/** Requests older than this are no longer shown to drivers. */
export const ASSISTANCE_TTL_MINUTES = 30

export async function getLiveSnapshot(): Promise<LiveSnapshot> {
  const db = getDb()
  const since = new Date(Date.now() - LIVE_MAX_AGE_SECONDS * 1000)

  const [stopRows, vehicleRows] = await Promise.all([
    db
      .selectDistinctOn([telemetry.stopId], {
        stopId: telemetry.stopId,
        passengerCount: telemetry.passengerCount,
        level: telemetry.level,
        cameraBlocked: telemetry.cameraBlocked,
        recordedAt: telemetry.recordedAt,
      })
      .from(telemetry)
      .where(and(isNotNull(telemetry.stopId), gt(telemetry.recordedAt, since)))
      .orderBy(telemetry.stopId, desc(telemetry.recordedAt)),
    db
      .selectDistinctOn([telemetry.vehicleId], {
        vehicleId: telemetry.vehicleId,
        passengerCount: telemetry.passengerCount,
        level: telemetry.level,
        cameraBlocked: telemetry.cameraBlocked,
        recordedAt: telemetry.recordedAt,
        plate: vehicles.plate,
        routeNumber: vehicles.routeNumber,
        seats: vehicles.seats,
        standing: vehicles.standing,
      })
      .from(telemetry)
      .innerJoin(vehicles, eq(vehicles.id, telemetry.vehicleId))
      .where(gt(telemetry.recordedAt, since))
      .orderBy(telemetry.vehicleId, desc(telemetry.recordedAt)),
  ])

  const snapshot: LiveSnapshot = { generatedAt: new Date().toISOString(), stops: {}, vehicles: {} }
  for (const row of stopRows) {
    snapshot.stops[row.stopId!] = {
      waiting: row.passengerCount,
      level: row.level,
      cameraBlocked: row.cameraBlocked,
      updatedAt: row.recordedAt.toISOString(),
    }
  }
  for (const row of vehicleRows) {
    snapshot.vehicles[row.vehicleId!] = {
      plate: row.plate,
      routeNumber: row.routeNumber,
      passengers: row.passengerCount,
      seats: row.seats,
      capacity: row.seats + row.standing,
      level: row.level,
      cameraBlocked: row.cameraBlocked,
      updatedAt: row.recordedAt.toISOString(),
    }
  }
  return snapshot
}

export async function getOpenAssistanceForRoute(routeNumber: string): Promise<AssistanceRequestView[]> {
  const since = new Date(Date.now() - ASSISTANCE_TTL_MINUTES * 60 * 1000)
  const rows = await getDb()
    .select({
      id: assistanceRequests.id,
      stopId: assistanceRequests.stopId,
      stopName: stops.name,
      routeNumber: assistanceRequests.routeNumber,
      status: assistanceRequests.status,
      createdAt: assistanceRequests.createdAt,
    })
    .from(assistanceRequests)
    .innerJoin(stops, eq(stops.id, assistanceRequests.stopId))
    .where(
      and(
        eq(assistanceRequests.routeNumber, routeNumber),
        inArray(assistanceRequests.status, ['pending', 'acknowledged']),
        gt(assistanceRequests.createdAt, since),
      ),
    )
    .orderBy(assistanceRequests.createdAt)

  return rows.map((r) => ({
    ...r,
    status: r.status as AssistanceRequestView['status'],
    createdAt: r.createdAt.toISOString(),
  }))
}
