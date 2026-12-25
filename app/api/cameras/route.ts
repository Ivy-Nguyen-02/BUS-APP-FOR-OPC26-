import { listCameras } from '@/lib/server/cameras'

/** Registered AI cameras (ids and what they watch; keys are never returned). */
export async function GET() {
  return Response.json(await listCameras())
}
