import { getDriverSession } from '@/lib/driver-auth'
import { getLiveSnapshot, getOpenAssistanceForRoute } from '@/lib/server/live'

/** Same as /api/live, plus open boarding-help requests on the signed-in driver's route. */
export async function GET() {
  const driver = await getDriverSession()
  if (!driver) return Response.json({ error: 'Not signed in' }, { status: 401 })
  const [snapshot, assistance] = await Promise.all([getLiveSnapshot(), getOpenAssistanceForRoute(driver.route)])
  return Response.json({ ...snapshot, assistance }, { headers: { 'Cache-Control': 'no-store' } })
}
