import { BUS_DATA_CACHE } from '@/lib/server/http-cache'
import { getRoutes } from '@/lib/server/routes'

/** All bus routes with their schedule. */
export async function GET() {
  return Response.json(await getRoutes(), { headers: BUS_DATA_CACHE })
}
