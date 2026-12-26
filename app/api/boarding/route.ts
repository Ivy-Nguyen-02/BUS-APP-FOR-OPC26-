import type { NextRequest } from 'next/server'
import { allowBoardingAction, boardingActionSchema, getBoardingForStop, recordBoarding } from '@/lib/server/boarding'

const NO_STORE = { 'Cache-Control': 'no-store' }

/** Boarding confirmations at a stop, by trip key: GET /api/boarding?stop=bach-khoa */
export async function GET(request: NextRequest) {
  const stopId = request.nextUrl.searchParams.get('stop')
  if (!stopId || stopId.includes('\0')) return Response.json({ error: 'Missing ?stop' }, { status: 400 })
  return Response.json(await getBoardingForStop(stopId), { headers: NO_STORE })
}

/**
 * A rider (on the station board or their phone) confirms whether they board one bus.
 * Body: { "stopId": "bach-khoa", "routeNumber": "08", "tripKey": "08.0.3.1234", "action": "board" | "unboard" | "none" }
 * Returns the stop's confirmations after the change.
 */
export async function POST(request: NextRequest) {
  const client = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  if (!allowBoardingAction(client)) {
    return Response.json({ error: 'Quá nhiều thao tác. Vui lòng thử lại sau ít phút.' }, { status: 429 })
  }
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Body must be JSON' }, { status: 400 })
  }
  const parsed = boardingActionSchema.safeParse(body)
  if (!parsed.success) return Response.json({ error: 'Invalid request', issues: parsed.error.issues }, { status: 400 })
  if (!(await recordBoarding(parsed.data))) return Response.json({ error: 'Không tìm thấy trạm hoặc tuyến.' }, { status: 404 })
  return Response.json(await getBoardingForStop(parsed.data.stopId), { headers: NO_STORE })
}
