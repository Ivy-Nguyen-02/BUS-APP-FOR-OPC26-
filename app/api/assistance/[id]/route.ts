import type { NextRequest } from 'next/server'
import { cancelAssistanceRequest, getAssistanceStatus } from '@/lib/server/assistance'

/** Within what the database column holds. */
const isId = (id: number) => Number.isInteger(id) && id > 0 && id <= 2_147_483_647

/** The rider's device passes the token it got when creating the request. */
async function read(request: NextRequest, ctx: RouteContext<'/api/assistance/[id]'>) {
  const { id } = await ctx.params
  const token = request.headers.get('x-assistance-token') ?? ''
  return { id: Number(id), token }
}

export async function GET(request: NextRequest, ctx: RouteContext<'/api/assistance/[id]'>) {
  const { id, token } = await read(request, ctx)
  if (!isId(id) || !token) return Response.json({ error: 'Not found' }, { status: 404 })
  const status = await getAssistanceStatus(id, token)
  if (!status) return Response.json({ error: 'Not found' }, { status: 404 })
  return Response.json(status, { headers: { 'Cache-Control': 'no-store' } })
}

export async function DELETE(request: NextRequest, ctx: RouteContext<'/api/assistance/[id]'>) {
  const { id, token } = await read(request, ctx)
  if (!isId(id) || !token || !(await cancelAssistanceRequest(id, token))) {
    return Response.json({ error: 'Not found' }, { status: 404 })
  }
  return new Response(null, { status: 204 })
}
