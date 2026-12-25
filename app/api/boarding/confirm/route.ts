import type { NextRequest } from 'next/server'
import { allowBoardingAction, confirmSchema, recordConfirmation } from '@/lib/server/boarding'
import { announceDeparture, publishStation } from '@/lib/server/waiting-socket'

/**
 * A visually impaired rider confirms, by voice or by button, that they board one bus.
 * Body: { "station_id": "bach-khoa", "route_id": "08", "bus_id": "08.0.3.1234", "confirmed": true,
 *         "method": "voice" | "button", "timestamp": "2026-12-06T14:55:00Z" }
 * The driver sees it on their dashboard; the admin page and the stop's device are told over /ws.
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
  const parsed = confirmSchema.safeParse(body)
  if (!parsed.success) return Response.json({ error: 'Invalid request', issues: parsed.error.issues }, { status: 400 })

  const result = await recordConfirmation(parsed.data)
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status })
  const { station_id, confirmed } = parsed.data
  await publishStation(station_id)
  announceDeparture(station_id, result.departsAt)
  return Response.json({ ok: true, confirmed }, { headers: { 'Cache-Control': 'no-store' } })
}
