import { getDriverSession } from '@/lib/driver-auth'
import { getRecentBoardingForRoute } from '@/lib/server/boarding'
import { getLiveSnapshot, getOpenAssistanceForRoute } from '@/lib/server/live'

/** Same as /api/live, plus open boarding-help requests and boarding confirmations on the signed-in driver's route. */
export async function GET() {
  const driver = await getDriverSession()
  if (!driver) return Response.json({ error: 'Not signed in' }, { status: 401 })
  const [snapshot, assistance, boarding] = await Promise.all([
    getLiveSnapshot(),
    getOpenAssistanceForRoute(driver.route),
    getRecentBoardingForRoute(driver.route),
  ])
  return Response.json({ ...snapshot, assistance, boarding }, { headers: { 'Cache-Control': 'no-store' } })
}
