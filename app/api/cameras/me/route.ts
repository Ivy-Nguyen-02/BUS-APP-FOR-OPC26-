import { listCameras } from '@/lib/server/cameras'
import { findCameraByKey } from '@/lib/server/telemetry'

/** Which camera a key belongs to (`Authorization: Bearer <camera key>`): a device checks its setup link with this. */
export async function GET(request: Request) {
  const auth = request.headers.get('authorization') ?? ''
  const key = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  const camera = key ? await findCameraByKey(key) : null
  const option = camera && (await listCameras()).find((c) => c.id === camera.id)
  if (!option) return Response.json({ error: 'Unknown camera key' }, { status: 401 })
  return Response.json(option, { headers: { 'Cache-Control': 'no-store' } })
}
