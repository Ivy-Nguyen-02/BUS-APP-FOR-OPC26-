import type { NextRequest } from 'next/server'
import type { CityFeed } from '@/lib/live-arrivals'
import { getCityFeed } from '@/lib/server/city-arrivals'

const MAX_STOPS = 8

/** Real buses heading for each stop: ?stops=<id>,<id>. Null for a stop without live data. */
export async function GET(request: NextRequest) {
  const ids = [...new Set((request.nextUrl.searchParams.get('stops') ?? '').split(',').filter(Boolean))]
  if (ids.length === 0 || ids.length > MAX_STOPS) {
    return Response.json({ error: `Give 1 to ${MAX_STOPS} stops: ?stops=<id>,<id>` }, { status: 400 })
  }
  const feeds = await Promise.all(ids.map(async (id): Promise<[string, CityFeed | null]> => [id, await getCityFeed(id)]))
  return Response.json(Object.fromEntries(feeds), { headers: { 'Cache-Control': 'no-store' } })
}
