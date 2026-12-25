import 'server-only'

import { and, eq, gt } from 'drizzle-orm'
import { z } from 'zod'
import { generateSecret, safeEqual, sha256 } from '@/lib/auth/password'
import { getDb } from '@/lib/db'
import { assistanceRequests, routes, stops } from '@/lib/db/schema'
import { ASSISTANCE_TTL_MINUTES } from './live'

export const createAssistanceSchema = z.object({
  stopId: z.string().min(1).max(64),
  routeNumber: z.string().min(1).max(16),
})

// --- Abuse limit: requests per client IP, in memory ---
const WINDOW_MS = 10 * 60 * 1000
const MAX_PER_WINDOW = 5
const recent = new Map<string, number[]>()

export function allowAssistanceRequest(clientKey: string) {
  const now = Date.now()
  const times = (recent.get(clientKey) ?? []).filter((t) => now - t < WINDOW_MS)
  if (times.length >= MAX_PER_WINDOW) {
    recent.set(clientKey, times)
    return false
  }
  times.push(now)
  recent.set(clientKey, times)
  return true
}

export async function createAssistanceRequest(stopId: string, routeNumber: string) {
  const db = getDb()
  const [[stop], [route]] = await Promise.all([
    db.select({ id: stops.id, name: stops.name }).from(stops).where(eq(stops.id, stopId)).limit(1),
    db.select({ number: routes.number }).from(routes).where(eq(routes.number, routeNumber)).limit(1),
  ])
  if (!stop) return { ok: false as const, status: 404, error: 'Không tìm thấy trạm.' }
  if (!route) return { ok: false as const, status: 404, error: 'Không tìm thấy tuyến xe.' }

  // The token lets only this rider's device check or cancel the request.
  const token = generateSecret()
  const [row] = await db
    .insert(assistanceRequests)
    .values({ stopId, routeNumber, tokenHash: sha256(token) })
    .returning({ id: assistanceRequests.id, createdAt: assistanceRequests.createdAt })
  return {
    ok: true as const,
    request: { id: row.id, token, stopId, stopName: stop.name, routeNumber, status: 'pending' as const, createdAt: row.createdAt.toISOString() },
  }
}

async function findOwned(id: number, token: string) {
  const [row] = await getDb().select().from(assistanceRequests).where(eq(assistanceRequests.id, id)).limit(1)
  return row && safeEqual(row.tokenHash, sha256(token)) ? row : null
}

export type AssistanceStatus = 'pending' | 'acknowledged' | 'cancelled' | 'expired'

export async function getAssistanceStatus(id: number, token: string) {
  const row = await findOwned(id, token)
  if (!row) return null
  const expired = Date.now() - row.createdAt.getTime() > ASSISTANCE_TTL_MINUTES * 60 * 1000
  const status: AssistanceStatus = row.status === 'pending' && expired ? 'expired' : row.status
  return { id: row.id, status, acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null }
}

export async function cancelAssistanceRequest(id: number, token: string) {
  const row = await findOwned(id, token)
  if (!row) return false
  const since = new Date(Date.now() - ASSISTANCE_TTL_MINUTES * 60 * 1000)
  await getDb()
    .update(assistanceRequests)
    .set({ status: 'cancelled' })
    .where(and(eq(assistanceRequests.id, id), gt(assistanceRequests.createdAt, since)))
  return true
}
