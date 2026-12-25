import { getRoutes } from '@/lib/server/routes'

/** All bus routes with their schedule. */
export async function GET() {
  return Response.json(await getRoutes())
}
