import type { NextRequest } from 'next/server'
import { BUS_DATA_CACHE } from '@/lib/server/http-cache'
import { nearestStops, stopsInBox } from '@/lib/server/planner'

const MAX_LIMIT = 40
/** Widest area served at once, in degrees: more than a large screen shows at the zoom where stops appear. */
const MAX_BOX = 0.3
const NUMBER = /^-?\d{1,3}(?:\.\d+)?$/

/**
 * Stops where a bus can be boarded.
 * ?near=<lat>,<lng>&limit=3 – nearest first; empty when none is within 5 km.
 * ?box=<south>,<west>,<north>,<east> – every stop in that map area.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const box = params.get('box')
  if (box !== null) {
    const parts = box.split(',')
    const [south, west, north, east] = parts.map(Number)
    const valid = parts.length === 4 && parts.every((p) => NUMBER.test(p)) && south < north && west < east
    if (!valid || north - south > MAX_BOX || east - west > MAX_BOX) {
      return Response.json({ error: 'Missing or invalid ?box=<south>,<west>,<north>,<east>' }, { status: 400 })
    }
    return Response.json(await stopsInBox({ south, west, north, east }), { headers: BUS_DATA_CACHE })
  }

  const m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(params.get('near') ?? '')
  if (!m || Math.abs(Number(m[1])) > 90 || Math.abs(Number(m[2])) > 180) {
    return Response.json({ error: 'Missing or invalid ?near=<lat>,<lng>' }, { status: 400 })
  }
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(params.get('limit')) || 3))
  return Response.json(await nearestStops(Number(m[1]), Number(m[2]), limit), { headers: BUS_DATA_CACHE })
}
