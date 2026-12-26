import 'server-only'

import { and, asc, desc, eq, gt, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '@/lib/db'
import { boardingConfirmations, routes, stops } from '@/lib/db/schema'
import { isCityTrip, prepareLine, tripDepartureMs, withCityFeed } from '@/lib/live-arrivals'
import type { BoardingEntry, BoardingMap, StationWaiting } from '@/lib/live-types'
import { getCityFeed } from './city-arrivals'
import { getStationData } from './stations'

/** A confirmation is about one bus that leaves within minutes; older rows are ignored. */
const KEEP_MINUTES = 15
/** Drivers only see what riders confirmed very recently for the stop ahead. */
const DRIVER_WINDOW_MINUTES = 3
const MAX_RIDERS = 200

export const boardingActionSchema = z.object({
  stopId: z.string().min(1).max(64),
  routeNumber: z.string().min(1).max(16),
  tripKey: z.string().regex(/^[\w.-]{1,64}$/),
  /** board: one more rider. unboard: one rider changed their mind. none: nobody boards this bus. */
  action: z.enum(['board', 'unboard', 'none']),
})
export type BoardingAction = z.infer<typeof boardingActionSchema>

// --- Abuse limit: taps per client IP, in memory (a busy station board shares one IP) ---
const WINDOW_MS = 60 * 1000
const MAX_PER_WINDOW = 120
const recent = new Map<string, number[]>()

export function allowBoardingAction(clientKey: string) {
  const now = Date.now()
  const times = (recent.get(clientKey) ?? []).filter((t) => now - t < WINDOW_MS)
  const allowed = times.length < MAX_PER_WINDOW
  if (allowed) times.push(now)
  recent.set(clientKey, times)
  return allowed
}

export async function recordBoarding({ stopId, routeNumber, tripKey, action }: BoardingAction) {
  const db = getDb()
  const [[stop], [route]] = await Promise.all([
    db.select({ id: stops.id }).from(stops).where(eq(stops.id, stopId)).limit(1),
    db.select({ number: routes.number }).from(routes).where(eq(routes.number, routeNumber)).limit(1),
  ])
  if (!stop || !route) return false

  const { riders, assisted } = boardingConfirmations
  await db
    .insert(boardingConfirmations)
    .values({ stopId, routeNumber, tripKey, riders: action === 'board' ? 1 : 0, noRiders: action === 'none' })
    .onConflictDoUpdate({
      target: [boardingConfirmations.stopId, boardingConfirmations.tripKey],
      set: {
        riders:
          action === 'board'
            ? sql`least(${riders} + 1, ${MAX_RIDERS})`
            : action === 'unboard'
              ? sql`greatest(${riders} - 1, ${assisted})`
              : // Someone else at the stop cannot call off a visually impaired rider's confirmation.
                sql`${assisted}`,
        noRiders: action === 'none' ? sql`${assisted} = 0` : false,
        updatedAt: new Date(),
      },
    })
  return true
}

/** Current confirmations at a stop, by trip key. */
export async function getBoardingForStop(stopId: string): Promise<BoardingMap> {
  const since = new Date(Date.now() - KEEP_MINUTES * 60 * 1000)
  const rows = await getDb()
    .select()
    .from(boardingConfirmations)
    .where(and(eq(boardingConfirmations.stopId, stopId), gt(boardingConfirmations.updatedAt, since)))
  return Object.fromEntries(rows.map((r) => [r.tripKey, { riders: r.riders, noRiders: r.noRiders }]))
}

/**
 * For a driver: the most recent confirmation at each stop of their route. A visually impaired rider's stays until
 * the bus has left, since a real bus may be confirmed long before it comes.
 */
export async function getRecentBoardingForRoute(routeNumber: string): Promise<Record<string, BoardingEntry>> {
  const since = new Date(Date.now() - DRIVER_WINDOW_MINUTES * 60 * 1000)
  const rows = await getDb()
    .select()
    .from(boardingConfirmations)
    .where(and(eq(boardingConfirmations.routeNumber, routeNumber), or(gt(boardingConfirmations.updatedAt, since), and(gt(boardingConfirmations.assisted, 0), gt(boardingConfirmations.departsAt, new Date())))))
    .orderBy(desc(boardingConfirmations.updatedAt))
  const byStop: Record<string, BoardingEntry> = {}
  for (const r of rows) byStop[r.stopId] ??= { riders: r.riders, noRiders: r.noRiders }
  return byStop
}

// --- Confirmations from the mode for visually impaired riders (POST /api/boarding/confirm) ---

export const confirmSchema = z.object({
  station_id: z.string().min(1).max(64),
  route_id: z.string().min(1).max(16),
  /** The bus calling at the stop once: `tripKey` in lib/live-arrivals.ts. */
  bus_id: z.string().regex(/^[\w.-]{1,64}$/),
  /** false takes back an earlier confirmation. */
  confirmed: z.boolean(),
  method: z.enum(['voice', 'button']),
  timestamp: z.iso.datetime({ offset: true }),
})
export type ConfirmPayload = z.infer<typeof confirmSchema>

/** Phone and server clocks may differ a little. */
const CLOCK_GRACE_MS = 10_000
/** A real bus may run later than predicted; the driver is told about its rider this much longer. */
const LATE_MS = 5 * 60_000

export async function recordConfirmation({ station_id: stopId, route_id: routeNumber, bus_id: tripKey, confirmed }: ConfirmPayload) {
  const station = await getStationData(stopId)
  const line = station?.lines.find((l) => l.route === routeNumber && tripKey.startsWith(`${l.route}.${l.direction}.`))
  if (!line) return { ok: false as const, status: 404, error: 'Không tìm thấy trạm, tuyến hoặc chuyến xe.' }
  const real = isCityTrip(tripKey)
  const [prepared] = withCityFeed([prepareLine(line)], stopId, real ? await getCityFeed(stopId) : null).lines
  // Taking a confirmation back must work even when the city no longer reports the bus.
  const departsMs = tripDepartureMs(prepared, stopId, tripKey) ?? (real && !confirmed ? Date.now() : null)
  if (departsMs === null) return { ok: false as const, status: 404, error: 'Không tìm thấy trạm, tuyến hoặc chuyến xe.' }
  if (departsMs < Date.now() - CLOCK_GRACE_MS) return { ok: false as const, status: 409, error: 'Xe đã rời trạm.' }

  const db = getDb()
  const { riders, assisted } = boardingConfirmations
  const departsAt = new Date(departsMs + (real && confirmed ? LATE_MS : 0))
  if (confirmed) {
    await db
      .insert(boardingConfirmations)
      .values({ stopId, routeNumber, tripKey, riders: 1, assisted: 1, departsAt })
      .onConflictDoUpdate({
        target: [boardingConfirmations.stopId, boardingConfirmations.tripKey],
        set: {
          riders: sql`least(${riders} + 1, ${MAX_RIDERS})`,
          assisted: sql`least(${assisted} + 1, ${MAX_RIDERS})`,
          noRiders: false,
          departsAt,
          updatedAt: new Date(),
        },
      })
  } else {
    await db
      .update(boardingConfirmations)
      .set({ riders: sql`greatest(${riders} - 1, 0)`, assisted: sql`${assisted} - 1`, updatedAt: new Date() })
      .where(and(eq(boardingConfirmations.stopId, stopId), eq(boardingConfirmations.tripKey, tripKey), gt(assisted, 0)))
  }
  return { ok: true as const, departsAt }
}

/** Visually impaired riders waiting for a bus that has not left yet, by stop. One stop only when `stopId` is given. */
export async function getStationsWaiting(stopId?: string): Promise<StationWaiting[]> {
  const b = boardingConfirmations
  const rows = await getDb()
    .select({ stopId: b.stopId, name: stops.name, tripKey: b.tripKey, routeNumber: b.routeNumber, assisted: b.assisted, departsAt: b.departsAt })
    .from(b)
    .innerJoin(stops, eq(stops.id, b.stopId))
    .where(and(gt(b.assisted, 0), gt(b.departsAt, new Date()), stopId ? eq(b.stopId, stopId) : undefined))
    .orderBy(asc(b.departsAt))
  const byStop = new Map<string, StationWaiting>()
  for (const r of rows) {
    const station = byStop.get(r.stopId) ?? { station_id: r.stopId, name: r.name, waiting: 0, buses: [] }
    station.waiting += r.assisted
    station.buses.push({ bus_id: r.tripKey, route_id: r.routeNumber, riders: r.assisted, departs_at: r.departsAt!.toISOString() })
    byStop.set(r.stopId, station)
  }
  return [...byStop.values()]
}
