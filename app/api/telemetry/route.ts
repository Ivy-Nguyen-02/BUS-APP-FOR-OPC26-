import { findCameraByKey, ingestTelemetry, telemetrySchema } from '@/lib/server/telemetry'

const MAX_BODY_BYTES = 4096

/**
 * AI cameras post one reading per call.
 *   Authorization: Bearer <camera API key>
 *   Body: the JSON printed by bus_ai_core/main_onboard_ai.py or main_station_ai.py
 */
export async function POST(request: Request) {
  const auth = request.headers.get('authorization') ?? ''
  const key = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!key) return Response.json({ error: 'Missing Authorization: Bearer <camera key>' }, { status: 401 })

  const camera = await findCameraByKey(key)
  if (!camera) return Response.json({ error: 'Unknown camera key' }, { status: 401 })

  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) return Response.json({ error: 'Body too large' }, { status: 413 })

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return Response.json({ error: 'Body must be JSON' }, { status: 400 })
  }

  const parsed = telemetrySchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: 'Invalid telemetry', issues: parsed.error.issues }, { status: 400 })
  }

  const result = await ingestTelemetry(camera, parsed.data)
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status })
  return Response.json({ ok: true, id: result.id, level: result.level }, { status: 201 })
}
