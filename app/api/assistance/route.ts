import { allowAssistanceRequest, createAssistanceRequest, createAssistanceSchema } from '@/lib/server/assistance'

/**
 * A visually impaired rider asks drivers on a route for boarding help at a stop.
 * Body: { "stopId": "bach-khoa", "routeNumber": "08" }
 * Returns the request id and a token; keep the token to check or cancel it.
 */
export async function POST(request: Request) {
  const client = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  if (!allowAssistanceRequest(client)) {
    return Response.json({ error: 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.' }, { status: 429 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Body must be JSON' }, { status: 400 })
  }
  const parsed = createAssistanceSchema.safeParse(body)
  if (!parsed.success) return Response.json({ error: 'Invalid request', issues: parsed.error.issues }, { status: 400 })

  const result = await createAssistanceRequest(parsed.data.stopId, parsed.data.routeNumber)
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status })
  return Response.json(result.request, { status: 201 })
}
