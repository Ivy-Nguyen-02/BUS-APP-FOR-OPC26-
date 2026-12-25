import type { NextRequest } from 'next/server'
import { getStationData } from '@/lib/server/stations'

/** One stop with the route directions that call there (ordered stops and road geometry): the first few, or all with ?all=1. */
export async function GET(request: NextRequest, ctx: RouteContext<'/api/stops/[id]'>) {
  const { id } = await ctx.params
  const station = await getStationData(id, request.nextUrl.searchParams.get('all') === '1' ? Infinity : undefined)
  if (!station) return Response.json({ error: 'Not found' }, { status: 404 })
  return Response.json(station)
}
