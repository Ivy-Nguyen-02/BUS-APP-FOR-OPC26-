import { eq } from 'drizzle-orm'
import type { NextRequest } from 'next/server'
import { getDb } from '@/lib/db'
import { routes } from '@/lib/db/schema'
import { formatRoute, getRouteStops } from '@/lib/server/routes'

/** One route with its schedule and ordered stops. */
export async function GET(_request: NextRequest, ctx: RouteContext<'/api/routes/[number]'>) {
  const { number } = await ctx.params
  const [row] = await getDb().select().from(routes).where(eq(routes.number, number)).limit(1)
  if (!row) return Response.json({ error: 'Not found' }, { status: 404 })
  return Response.json({ ...formatRoute(row), stops: await getRouteStops(number) })
}
