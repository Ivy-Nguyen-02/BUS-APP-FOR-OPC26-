import type { NextRequest } from 'next/server'
import { briefLine } from '@/lib/live-arrivals'
import { BUS_DATA_CACHE } from '@/lib/server/http-cache'
import { getStationData } from '@/lib/server/stations'

/** One stop with the route directions that call there (ordered stops and road geometry): the first few, or all with ?all=1. ?brief=1 gives prepared lines with only what a countdown needs. */
export async function GET(request: NextRequest, ctx: RouteContext<'/api/stops/[id]'>) {
  const { id } = await ctx.params
  // The database refuses this character.
  if (id.includes('\0')) return Response.json({ error: 'Not found' }, { status: 404 })
  const station = await getStationData(id, request.nextUrl.searchParams.get('all') === '1' ? Infinity : undefined)
  if (!station) return Response.json({ error: 'Not found' }, { status: 404 })
  const brief = request.nextUrl.searchParams.get('brief') === '1'
  const answer = brief ? { ...station, lines: station.lines.map((line) => briefLine(line, id)) } : station
  return Response.json(answer, { headers: BUS_DATA_CACHE })
}
