import type { NextRequest } from 'next/server'
import { nearestStops } from '@/lib/server/planner'

const MAX_LIMIT = 10

/** Stops where a bus can be boarded, nearest first: ?near=<lat>,<lng>&limit=3. Empty when none is within 2 km. */
export async function GET(request: NextRequest) {
  const m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(request.nextUrl.searchParams.get('near') ?? '')
  if (!m || Math.abs(Number(m[1])) > 90 || Math.abs(Number(m[2])) > 180) {
    return Response.json({ error: 'Missing or invalid ?near=<lat>,<lng>' }, { status: 400 })
  }
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(request.nextUrl.searchParams.get('limit')) || 3))
  return Response.json(await nearestStops(Number(m[1]), Number(m[2]), limit))
}
