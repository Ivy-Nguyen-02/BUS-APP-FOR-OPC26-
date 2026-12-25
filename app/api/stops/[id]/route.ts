import type { NextRequest } from 'next/server'
import { getStationData } from '@/lib/server/stations'

/** One stop with every route direction that calls there (ordered stops and road geometry). */
export async function GET(_request: NextRequest, ctx: RouteContext<'/api/stops/[id]'>) {
  const { id } = await ctx.params
  const station = await getStationData(id)
  if (!station) return Response.json({ error: 'Not found' }, { status: 404 })
  return Response.json(station)
}
