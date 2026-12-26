import { z } from 'zod'
import { distanceMeters } from '@/lib/route-geometry'
import { rateLimiter } from '@/lib/server/rate-limit'
import { walkRoute } from '@/lib/server/walk'
import { MAX_WALK_M } from '@/lib/walk'

const point = z.tuple([z.number().min(8).max(24), z.number().min(102).max(110)])
/** The free plan allows 20,000 a month for everyone together. */
const allow = rateLimiter(40, 10 * 60 * 1000)
const schema = z.object({ from: point, to: point })

/** Directions on foot, for the voice guide. Body: { "from": [lat, lng], "to": [lat, lng] }. A POST, so that nobody's position ends up in an address or a log. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Invalid request' }, { status: 400 })
  if (distanceMeters(parsed.data.from, parsed.data.to) > MAX_WALK_M) return Response.json({ error: 'Too far to walk' }, { status: 400 })
  if (!allow(request)) return Response.json({ error: 'Too many requests' }, { status: 429 })
  const route = await walkRoute(parsed.data.from, parsed.data.to)
  if (!route) return Response.json({ error: 'No directions' }, { status: 503 })
  return Response.json(route, { headers: { 'Cache-Control': 'no-store' } })
}
