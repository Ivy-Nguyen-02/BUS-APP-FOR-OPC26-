import 'server-only'

import { WebSocket, WebSocketServer } from 'ws'
import { safeEqual } from '@/lib/auth/password'
import { hmac } from '@/lib/auth/secret'
import type { StationWaiting, WaitingMessage } from '@/lib/live-types'
import { getStationsWaiting } from './boarding'
import { findCameraByKey } from './telemetry'

/**
 * ws://<server>:3001/ws tells who is waiting at the stops, as it changes:
 *   ?ticket=<from /api/admin/waiting>   the admin page; every stop
 *   ?key=<station camera key>           the device at a stop (ESP32); that stop only
 * Next.js route handlers cannot hold a WebSocket, so it listens on a port of its own (SMARTBUS_WS_PORT).
 * Clients are kept in this process: with several server instances, each only tells its own.
 */
const DEFAULT_PORT = 3001
const TICKET_MS = 60_000
/** An admin connects again after this long, which checks that they are still signed in. */
const ADMIN_SESSION_MS = 10 * 60_000
const PING_MS = 30_000

type Client = { socket: WebSocket; /** null: every stop. */ stopId: string | null; alive: boolean }
type Hub = { clients: Set<Client>; port: number | null }

// Route handlers and instrumentation.ts are bundled apart; both must reach the same clients.
const globalForHub = globalThis as typeof globalThis & { __smartbusHub?: Hub }
const hub = (globalForHub.__smartbusHub ??= { clients: new Set(), port: null })

/** The port /ws listens on, or null when it is not running. */
export const waitingSocketPort = () => hub.port

export function createWaitingTicket() {
  const expires = String(Date.now() + TICKET_MS)
  return `${expires}.${hmac('waiting-socket', expires)}`
}

function validTicket(ticket: string) {
  const [expires, signature = ''] = ticket.split('.')
  return safeEqual(signature, hmac('waiting-socket', expires)) && Number(expires) > Date.now()
}

function send(client: Client, message: WaitingMessage) {
  if (client.socket.readyState === WebSocket.OPEN) client.socket.send(JSON.stringify(message))
}

async function stationNow(stopId: string): Promise<StationWaiting> {
  const [station] = await getStationsWaiting(stopId)
  return station ?? { station_id: stopId, name: '', waiting: 0, buses: [] }
}

/** Sends the current state of a stop to the admins and to the device there. */
export async function publishStation(stopId: string) {
  const audience = [...hub.clients].filter((c) => c.stopId === null || c.stopId === stopId)
  if (audience.length === 0) return
  try {
    const station = await stationNow(stopId)
    for (const client of audience) send(client, { type: 'station', station })
  } catch (error) {
    // The confirmation itself is saved; clients catch up on the next message.
    console.error('[ws] cannot publish', stopId, error)
  }
}

/** Once the bus has left, its riders no longer count as waiting. */
export function announceDeparture(stopId: string, departsAt: Date) {
  setTimeout(() => void publishStation(stopId), Math.max(0, departsAt.getTime() - Date.now()) + 200).unref()
}

/** The stop this client may follow (null: all), or undefined when it may not connect. */
async function authorize(url: URL): Promise<string | null | undefined> {
  const ticket = url.searchParams.get('ticket')
  if (ticket) return validTicket(ticket) ? null : undefined
  const key = url.searchParams.get('key')
  const camera = key ? await findCameraByKey(key) : null
  return camera?.stopId ?? undefined
}

export function startWaitingSocket() {
  // Serverless hosts cannot keep a port open; the admin page then polls.
  if (hub.port !== null || process.env.VERCEL) return
  const port = Number(process.env.SMARTBUS_WS_PORT ?? DEFAULT_PORT)
  const server = new WebSocketServer({
    port,
    path: '/ws',
    maxPayload: 1024,
    verifyClient: ({ req }, done) => {
      authorize(new URL(req.url ?? '/', 'http://localhost'))
        .then((stopId) => {
          if (stopId === undefined) return done(false, 401)
          Object.assign(req, { stopId })
          done(true)
        })
        .catch(() => done(false, 500))
    },
  })
  server.on('listening', () => {
    hub.port = port
    console.info(`[ws] ready on port ${port}, path /ws`)
  })
  server.on('error', (error) => console.warn(`[ws] not available, the admin page will poll instead: ${error.message}`))
  server.on('connection', async (socket, req) => {
    const { stopId } = req as typeof req & { stopId: string | null }
    const client: Client = { socket, stopId, alive: true }
    hub.clients.add(client)
    const expiry = stopId === null ? setTimeout(() => socket.close(1000), ADMIN_SESSION_MS) : undefined
    socket.on('pong', () => (client.alive = true))
    socket.on('error', () => socket.terminate())
    socket.on('close', () => {
      clearTimeout(expiry)
      hub.clients.delete(client)
    })
    try {
      send(client, stopId === null ? { type: 'stations', stations: await getStationsWaiting() } : { type: 'station', station: await stationNow(stopId) })
    } catch {
      socket.close(1011)
    }
  })
  // Drop devices that lost power or Wi-Fi without saying goodbye.
  setInterval(() => {
    for (const client of hub.clients) {
      if (!client.alive) client.socket.terminate()
      client.alive = false
      if (client.socket.readyState === WebSocket.OPEN) client.socket.ping()
    }
  }, PING_MS).unref()
}
