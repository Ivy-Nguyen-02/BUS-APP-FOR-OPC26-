import { eq } from 'drizzle-orm'
import type { NextRequest } from 'next/server'
import { getDb } from '@/lib/db'
import { routes } from '@/lib/db/schema'
import { BUS_DATA_CACHE } from '@/lib/server/http-cache'
import { formatRoute, getRouteDirections } from '@/lib/server/routes'

/** One route with its schedule and, per direction (0 lượt đi, 1 lượt về), its ordered stops and road geometry. */
export async function GET(_request: NextRequest, ctx: RouteContext<'/api/routes/[number]'>) {
  const { number } = await ctx.params
  const [row] = await getDb().select().from(routes).where(eq(routes.number, number)).limit(1)
  if (!row) return Response.json({ error: 'Not found' }, { status: 404 })
  const directions = await getRouteDirections(number)
  // `stops` (lượt đi) is kept for older clients.
  return Response.json({ ...formatRoute(row), active: row.active, directions, stops: directions[0]?.stops ?? [] }, { headers: BUS_DATA_CACHE })
}
