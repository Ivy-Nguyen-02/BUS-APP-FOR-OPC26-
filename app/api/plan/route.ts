import type { NextRequest } from 'next/server'
import type { Place } from '@/lib/plan-types'
import { planTrip, searchPlaces } from '@/lib/server/planner'

/**
 * Bus trips between two points.
 *   ?from=<lat>,<lng>            where the rider is (or ?fromq=<tên nơi đi>)
 *   &to=<lat>,<lng>&toName=…     a place picked from /api/places, or &toq=<tên nơi đến, địa chỉ> to look it up
 *   &sure=1|0                    the place was said, not typed; 0 when it may not have been said to the app: take only a name that is all there
 */
export const GET = (request: NextRequest) => plan(request.nextUrl.searchParams)

/** The same, asked for by voice: where the rider is and what they said stay out of the address, and so out of logs. */
export async function POST(request: NextRequest) {
  const asked: unknown = await request.json().catch(() => null)
  if (typeof asked !== 'object' || asked === null) return Response.json({ error: 'Give the trip as JSON' }, { status: 400 })
  return plan(new URLSearchParams(Object.entries(asked).map(([name, value]) => [name, String(value)])))
}

async function plan(params: URLSearchParams) {
  const fromPoint = parsePoint(params.get('from'))
  const from = await resolve(params.get('fromq'), fromPoint, params.get('fromName') ?? 'Vị trí của bạn', undefined)
  if (!from) return Response.json({ error: 'Không tìm thấy điểm đi. Hãy chọn một nơi trong danh sách gợi ý.' }, { status: 404 })
  const to = await resolve(params.get('toq'), parsePoint(params.get('to')), params.get('toName') ?? 'Điểm đến', from.position, params.get('sure'))
  if (!to) return Response.json({ error: 'Không tìm thấy điểm đến. Hãy thử số nhà và tên đường, hoặc tên một nơi gần đó như chợ, chùa, trường, bệnh viện.' }, { status: 404 })
  return Response.json(await planTrip(from, to))
}

async function resolve(query: string | null, point: [number, number] | null, name: string, around: [number, number] | undefined, sure: string | null = null): Promise<Place | null> {
  if (point) return { name: name.slice(0, 120), detail: null, position: point }
  if (!query?.trim()) return null
  const [place] = await searchPlaces(query.slice(0, 80), around, { limit: 1, spoken: sure !== null, sure: sure !== '0' })
  return place ?? null
}

function parsePoint(value: string | null): [number, number] | null {
  const m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(value ?? '')
  if (!m) return null
  const lat = Number(m[1])
  const lng = Number(m[2])
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null
}
