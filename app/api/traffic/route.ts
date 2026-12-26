import { connection } from 'next/server'
import { hasTraffic } from '@/lib/server/traffic'

/** Whether this server has traffic data, for the Android app: it shows the button only then. */
export async function GET() {
  await connection()
  return Response.json({ available: hasTraffic() }, { headers: { 'Cache-Control': 'no-store' } })
}
