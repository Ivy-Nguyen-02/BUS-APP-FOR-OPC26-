import { getAdminSession } from '@/lib/admin-auth'
import { getStationsWaiting } from '@/lib/server/boarding'
import { createWaitingTicket, waitingSocketPort } from '@/lib/server/waiting-socket'

/** For a signed-in admin: who is waiting now, and what is needed to follow it live over /ws. */
export async function GET() {
  if (!(await getAdminSession())) return Response.json({ error: 'Not signed in' }, { status: 401 })
  const port = waitingSocketPort()
  return Response.json(
    { stations: await getStationsWaiting(), socket: port === null ? null : { port, ticket: createWaitingTicket() } },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
