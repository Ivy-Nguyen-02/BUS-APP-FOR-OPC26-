import { useEffect, useRef, useState } from 'react'
import { SAY } from './guide-script'

/** A request for help this device sent. The token lets only this device follow it or take it back. */
type RequestRef = { id: number; token: string; stopId: string; stopName: string; routeNumber: string; createdAt: string }
export type AssistanceStatus = 'pending' | 'acknowledged' | 'cancelled' | 'expired'
/** Where the rider waits, and for which bus. `missed` counts the buses that left without them. */
export type Pickup = { stopId: string; route: string; missed: number }
/** The help request, for the voice commands of the trip. */
export type HelpControls = { ask: (quiet?: boolean) => void; cancel: (quiet?: boolean) => void }
type Api = (path: string, init?: RequestInit) => Promise<Response>

const POLL_MS = 4000
/** Lets the trip open, and one opened by mistake be left, before the driver is asked. */
const ASK_AFTER_MS = 1500
const RETRY_MS = 30_000
const MAX_RETRIES = 10
/** Requests that ran out, or that the server no longer knows, are sent again this often. */
const MAX_RENEWALS = 5

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Takes a request back. True once the server no longer has it open; otherwise a driver may still look for the rider. */
export async function withdrawRequest(api: Api, request: { id: number; token: string }, tries = 4) {
  for (let i = 0; i < tries; i++) {
    if (i > 0) await wait(3000 * i)
    try {
      // keepalive: also when the page is being closed.
      const res = await api(`/api/assistance/${request.id}`, { method: 'DELETE', headers: { 'x-assistance-token': request.token }, keepalive: true })
      if (res.ok || res.status === 404) return true
    } catch {
      // Offline: try again.
    }
  }
  return false
}

/** What the block on screen says: the driver is told by default, without the rider asking. */
export const helpTitle = (asking: boolean, acknowledged: boolean) =>
  asking ? 'Đang tự động báo tài xế giúp bạn lên xe…' : acknowledged ? 'Tài xế đã nhận lời giúp bạn lên xe' : 'Đã tự động báo tài xế giúp bạn lên xe'
export const helpDetail = (stopName: string, acknowledged: boolean) => `Trạm ${stopName}${acknowledged ? '' : ' · chờ tài xế xác nhận'}`

type Options = {
  /** Null while the rider is not waiting for a bus. */
  pickup: Pickup | null
  stored: readonly [RequestRef | null, (next: RequestRef | null) => void]
  api: Api
  speak: (text: string) => void
  /** Something to tell the rider once the voice is free. */
  onNews: (text: string) => void
}

/**
 * Asks the driver to help a visually impaired rider board, by itself for every bus waited for, and keeps the request
 * alive until the rider has boarded, leaves the trip or calls it off. Shared by the web and the Android app.
 */
export function useAssistance({ pickup, stored: [request, setRequest], api, speak, onNews }: Options) {
  const [status, setStatus] = useState<AssistanceStatus | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The wait (`stop|route`) whose first request has gone out, failed or been called off. */
  const [settled, setSettled] = useState('')
  const announced = useRef<number | null>(null)

  const stopId = pickup?.stopId
  const route = pickup?.route
  const missed = pickup?.missed ?? 0
  const latest = useRef(request)
  latest.current = request
  const store = (next: RequestRef | null) => {
    latest.current = next
    setRequest(next)
  }
  const isFor = (r: RequestRef | null, stop?: string, line?: string) => r !== null && r.stopId === stop && r.routeNumber === line
  /** The bus waited for now, and the one the rider wants no help with. */
  const waitingFor = useRef('')
  const declined = useRef('')
  const busy = useRef(false)
  const retries = useRef(0)
  const renewals = useRef(0)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  /** 'rider': asked for just now. The others go by themselves; 'renew' replaces a request that ended, without a word. */
  async function send(why: 'rider' | 'first' | 'retry' | 'renew') {
    if (!stopId || !route) return
    if (busy.current) {
      // Still busy with the stop before this one.
      if (why === 'first') retryTimer.current = setTimeout(() => void send('first'), 1000)
      return
    }
    const key = `${stopId}|${route}`
    busy.current = true
    clearTimeout(retryTimer.current)
    setSending(true)
    setError(null)
    let message = 'Không gửi được yêu cầu. Hãy kiểm tra mạng.'
    try {
      if (latest.current) await withdrawRequest(api, latest.current, 1)
      const res = await api('/api/assistance', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stopId, routeNumber: route }) })
      const data = (await res.json()) as RequestRef & { error?: string }
      if (res.ok) {
        // Left or boarded in the meantime.
        if (waitingFor.current !== key) return void withdrawRequest(api, data)
        retries.current = 0
        announced.current = null
        setStatus('pending')
        store(data)
        if (why === 'rider') speak(SAY.helpSent(route))
        else if (why !== 'renew') onNews(SAY.helpSent(route))
        return
      }
      message = data.error ?? message
    } catch {
      // Offline: the message above.
    } finally {
      busy.current = false
      setSending(false)
      setSettled(key)
    }
    if (waitingFor.current !== key) return
    setError(message)
    if (why === 'rider') speak(SAY.helpNotSent)
    else if (why === 'first') onNews(SAY.helpNotSent)
    if (retries.current++ < MAX_RETRIES) retryTimer.current = setTimeout(() => void send('retry'), RETRY_MS)
  }

  // Follow the request until the driver confirms it, or it is cancelled or runs out.
  useEffect(() => {
    if (!request) return setStatus(null)
    const current = request
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    function renew() {
      if (waitingFor.current !== `${current.stopId}|${current.routeNumber}` || renewals.current >= MAX_RENEWALS) return
      renewals.current++
      void send('renew')
    }
    async function poll() {
      try {
        const res = await api(`/api/assistance/${current.id}`, { headers: { 'x-assistance-token': current.token }, cache: 'no-store' })
        if (stopped) return
        if (res.status === 404) {
          store(null)
          return renew()
        }
        if (res.ok) {
          const next = ((await res.json()) as { status: AssistanceStatus }).status
          if (stopped) return
          setStatus(next)
          if (next === 'acknowledged' && announced.current !== current.id) {
            announced.current = current.id
            onNews(SAY.helpAccepted(current.routeNumber, current.stopName))
          }
          if (next === 'expired' || next === 'cancelled') return renew()
          if (next !== 'pending') return
        }
      } catch {
        // Network error: try again on the next tick.
      }
      if (!stopped) timer = setTimeout(() => void poll(), POLL_MS)
    }
    void poll()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.id])

  // Asked without being told to; taken back when the rider has boarded or leaves the trip, so that no driver looks for them.
  useEffect(() => {
    if (!stopId || !route) return
    const key = `${stopId}|${route}`
    waitingFor.current = key
    retries.current = renewals.current = 0
    const timer = setTimeout(() => {
      if (!isFor(latest.current, stopId, route) && declined.current !== key) void send('first')
      else setSettled(key)
    }, ASK_AFTER_MS)
    return () => {
      clearTimeout(timer)
      clearTimeout(retryTimer.current)
      waitingFor.current = ''
      const mine = latest.current
      if (!mine || !isFor(mine, stopId, route)) return
      store(null)
      void withdrawRequest(api, mine)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopId, route])

  // The driver who said yes has left without the rider: the next one has to be asked.
  useEffect(() => {
    if (missed > 0 && status === 'acknowledged') void send('renew')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missed])

  const active = isFor(request, stopId, route) && status !== 'expired' && status !== 'cancelled'
  /** A request is on its way, or about to go by itself: there is nothing for the rider to press. */
  const asking = !active && (sending || (pickup !== null && settled !== `${stopId}|${route}`))

  /** `quiet` when something else is said about it. */
  function ask(quiet = false) {
    declined.current = ''
    retries.current = 0
    if (!active || !request) return void send(quiet ? 'renew' : 'rider')
    if (quiet) return
    speak(status === 'acknowledged' ? SAY.helpAccepted(request.routeNumber, request.stopName) : SAY.helpSent(request.routeNumber))
  }

  async function cancel(quiet = false) {
    const mine = latest.current
    declined.current = `${stopId}|${route}`
    setSettled(declined.current)
    clearTimeout(retryTimer.current)
    if (mine) {
      if (!(await withdrawRequest(api, mine, 1))) {
        declined.current = ''
        return speak(SAY.helpCancelFailed)
      }
      if (latest.current?.id === mine.id) store(null)
    }
    setError(null)
    if (!quiet) speak(SAY.helpCancelled)
  }

  return { active, asking, status, error, ask, cancel }
}
