import 'server-only'

import { and, asc, eq, or, sql, isNull } from 'drizzle-orm'
import { generateSecret, safeEqual, sha256 } from '@/lib/auth/password'
import { getDb } from '@/lib/db'
import { cameras, routeStops, stops, vehicles } from '@/lib/db/schema'
import { DEMO_ROUTE } from '@/lib/db/seed'
import { LIVE_MAX_AGE_SECONDS } from '@/lib/live-types'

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

/** Whether a device may count for a bus: nobody does yet, this device already does, or another camera does. */
export type BusCameraState =
  | { status: 'free' | 'mine' }
  | { status: 'taken'; /** Sending counts right now. */ active: boolean; lastSeenAt: string | null }

async function findBusCamera(vehicleId: string, savedKey: string | null) {
  const rows = await getDb()
    .select()
    .from(cameras)
    .where(and(eq(cameras.kind, 'bus'), eq(cameras.vehicleId, vehicleId)))
    .orderBy(sql`${cameras.lastSeenAt} desc nulls last`, asc(cameras.id))
  const savedHash = savedKey ? sha256(savedKey) : null
  const mine = savedHash ? rows.find((r) => safeEqual(r.keyHash, savedHash)) : undefined
  return { mine, other: mine ? undefined : rows[0] }
}

function busCameraState({ mine, other }: Awaited<ReturnType<typeof findBusCamera>>): BusCameraState {
  if (!other) return { status: mine ? 'mine' : 'free' }
  const seen = other.lastSeenAt
  return {
    status: 'taken',
    active: seen !== null && Date.now() - seen.getTime() <= LIVE_MAX_AGE_SECONDS * 1000,
    lastSeenAt: seen?.toISOString() ?? null,
  }
}

export async function getBusCameraState(vehicleId: string, savedKey: string | null) {
  return busCameraState(await findBusCamera(vehicleId, savedKey))
}

/**
 * Make a device the camera of this bus. The caller must have checked that the user drives it.
 * A bus has one camera: another one is only replaced (its key stops working) with `takeOver`.
 */
export async function claimBusCamera(
  vehicleId: string,
  savedKey: string | null,
  takeOver: boolean,
): Promise<{ ok: true; id: string; key: string } | { ok: false; state: BusCameraState }> {
  const db = getDb()
  let found = await findBusCamera(vehicleId, savedKey)
  if (found.mine && savedKey) return { ok: true, id: found.mine.id, key: savedKey }

  const key = generateSecret()
  if (!found.other) {
    const [created] = await db
      .insert(cameras)
      .values({ id: vehicleId, kind: 'bus', vehicleId, keyHash: sha256(key) })
      .onConflictDoNothing()
      .returning({ id: cameras.id })
    if (created) return { ok: true, id: created.id, key }
    // Another device was a moment faster.
    found = await findBusCamera(vehicleId, savedKey)
  }
  if (!found.other || !takeOver) return { ok: false, state: busCameraState(found) }
  await db.update(cameras).set({ keyHash: sha256(key) }).where(eq(cameras.id, found.other.id))
  return { ok: true, id: found.other.id, key }
}
