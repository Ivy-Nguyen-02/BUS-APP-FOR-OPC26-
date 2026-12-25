import 'server-only'

import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { safeEqual, sha256 } from '@/lib/auth/password'
import { busLevel, stationLevel } from '@/lib/crowd'
import { getDb } from '@/lib/db'
import { cameras, telemetry, vehicles } from '@/lib/db/schema'

/**
 * The JSON the bus_ai_core scripts print every 2 seconds. Onboard cameras send
 * bus_id, station cameras send station_id.
 */
export const telemetrySchema = z
  .object({
    bus_id: z.string().max(64).optional(),
    station_id: z.string().max(64).optional(),
    passenger_count: z.number().int().min(0).max(1000),
    density_status: z.string().max(64).optional(),
    is_camera_blocked: z.boolean().optional(),
    /** Unix seconds. */
    timestamp: z.number().optional(),
  })
  .refine((v) => Boolean(v.bus_id) !== Boolean(v.station_id), {
    message: 'Send exactly one of bus_id or station_id',
  })

export type TelemetryPayload = z.infer<typeof telemetrySchema>

export async function findCameraByKey(key: string) {
  const keyHash = sha256(key)
  const [camera] = await getDb().select().from(cameras).where(eq(cameras.keyHash, keyHash)).limit(1)
  return camera && safeEqual(camera.keyHash, keyHash) ? camera : null
}

type Camera = NonNullable<Awaited<ReturnType<typeof findCameraByKey>>>

const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000

function recordedAt(timestamp: number | undefined, now: Date) {
  if (timestamp === undefined) return now
  const ms = timestamp * 1000
  // Trust the camera clock only when it is close to ours.
  return Math.abs(ms - now.getTime()) <= MAX_CLOCK_SKEW_MS ? new Date(ms) : now
}

export async function ingestTelemetry(camera: Camera, payload: TelemetryPayload) {
  const sentId = payload.bus_id ?? payload.station_id
  const sentKind = payload.bus_id ? 'bus' : 'station'
  if (sentId !== camera.id || sentKind !== camera.kind) {
    return { ok: false as const, status: 403, error: `This key belongs to ${camera.kind} camera ${camera.id}` }
  }

  const db = getDb()
  const now = new Date()
  let level
  if (camera.kind === 'bus') {
    const [vehicle] = await db.select().from(vehicles).where(eq(vehicles.id, camera.vehicleId!)).limit(1)
    if (!vehicle) return { ok: false as const, status: 409, error: `Vehicle ${camera.vehicleId} not found` }
    level = busLevel(payload.passenger_count, vehicle.seats, vehicle.standing)
  } else {
    level = stationLevel(payload.passenger_count)
  }

  const [row] = await db
    .insert(telemetry)
    .values({
      cameraId: camera.id,
      vehicleId: camera.vehicleId,
      stopId: camera.stopId,
      passengerCount: payload.passenger_count,
      level,
      rawStatus: payload.density_status ?? null,
      cameraBlocked: payload.is_camera_blocked ?? false,
      recordedAt: recordedAt(payload.timestamp, now),
      receivedAt: now,
    })
    .returning({ id: telemetry.id })
  await db.update(cameras).set({ lastSeenAt: now }).where(eq(cameras.id, camera.id))

  return { ok: true as const, id: row.id, level }
}
