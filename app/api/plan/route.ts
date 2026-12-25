import type { NextRequest } from 'next/server'
import type { Place } from '@/lib/plan-types'
import { planTrip, searchPlaces } from '@/lib/server/planner'

/**
 * Bus trips between two points.
 *   ?from=<lat>,<lng>            where the rider is (or ?fromq=<tên nơi đi>)
 *   &to=<lat>,<lng>&toName=…     a place picked from /api/places, or &toq=<tên nơi đến> to look it up
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const fromPoint = parsePoint(params.get('from'))
  const from = await resolve(params.get('fromq'), fromPoint, params.get('fromName') ?? 'Vị trí của bạn', undefined)
  if (!from) return Response.json({ error: 'Không tìm thấy điểm đi. Hãy chọn một nơi trong danh sách gợi ý.' }, { status: 404 })
  const to = await resolve(params.get('toq'), parsePoint(params.get('to')), params.get('toName') ?? 'Điểm đến', from.position)
  if (!to) return Response.json({ error: 'Không tìm thấy điểm đến. Hãy thử tên một trạm, bến xe, trường, bệnh viện hoặc chợ.' }, { status: 404 })
  return Response.json(await planTrip(from, to))
}

async function resolve(query: string | null, point: [number, number] | null, name: string, around: [number, number] | undefined): Promise<Place | null> {
  if (point) return { name: name.slice(0, 120), detail: null, position: point }
  if (!query?.trim()) return null
  const [place] = await searchPlaces(query.slice(0, 80), around, 1)
  return place ?? null
}

function parsePoint(value: string | null): [number, number] | null {
  const m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(value ?? '')
  if (!m) return null
  const lat = Number(m[1])
  const lng = Number(m[2])
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null
}
