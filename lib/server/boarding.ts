import 'server-only'

import { and, desc, eq, gt, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '@/lib/db'
import { boardingConfirmations, routes, stops } from '@/lib/db/schema'
import type { BoardingEntry, BoardingMap } from '@/lib/live-types'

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

  const riders = boardingConfirmations.riders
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
              ? sql`greatest(${riders} - 1, 0)`
              : sql`0`,
        noRiders: action === 'none',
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

/** For a driver: the most recent confirmation at each stop of their route. */
export async function getRecentBoardingForRoute(routeNumber: string): Promise<Record<string, BoardingEntry>> {
  const since = new Date(Date.now() - DRIVER_WINDOW_MINUTES * 60 * 1000)
  const rows = await getDb()
    .select()
    .from(boardingConfirmations)
    .where(and(eq(boardingConfirmations.routeNumber, routeNumber), gt(boardingConfirmations.updatedAt, since)))
    .orderBy(desc(boardingConfirmations.updatedAt))
  const byStop: Record<string, BoardingEntry> = {}
  for (const r of rows) byStop[r.stopId] ??= { riders: r.riders, noRiders: r.noRiders }
  return byStop
}
