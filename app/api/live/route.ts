import { getLiveSnapshot } from '@/lib/server/live'

/** Latest AI camera readings for every stop and bus (cameras silent for over a minute are left out). */
export async function GET() {
  return Response.json(await getLiveSnapshot(), { headers: { 'Cache-Control': 'no-store' } })
}
