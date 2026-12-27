'use client'

import { useEffect, useState } from 'react'
import { KEEP_ON_SEC, passFor, type BoardingPassAnswer } from './boarding-pass'

const RETRY_MS = 5000

/** Buses the code has opened for, so that it does not come back after being closed. */
const shown = new Set<string>()

/** Keeps the screen on while `on`; the browser lets go when the app is left, so it is asked for again on return. */
function useScreenOn(on: boolean) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return
    let lock: WakeLockSentinel | null = null
    let over = false
    const hold = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then(
        (got) => {
          if (over) void got.release()
          else lock = got
        },
        () => {},
      )
    }
    hold()
    document.addEventListener('visibilitychange', hold)
    return () => {
      over = true
      document.removeEventListener('visibilitychange', hold)
      void lock?.release().catch(() => {})
    }
  }, [on])
}

/** The bus the rider said they board, or null. `here` once it is at the stop. */
type Trip = { tripKey: string; route: string; etaSec: number; here: boolean; simulated: boolean } | null

/**
 * The rider's QR code, fetched as soon as they say they board a bus and opened when that bus arrives. It is kept in
 * memory only. Once open it stays until it is closed, also when the bus has left the list.
 */
export function useBoardingPass(trip: Trip) {
  const [answer, setAnswer] = useState<BoardingPassAnswer | null>(null)
  /** The route it is open for. */
  const [open, setOpen] = useState<{ route: string; simulated: boolean } | null>(null)
  const wanted = trip !== null

  useEffect(() => {
    if (!wanted || answer) return
    let over = false
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const res = await fetch('/api/boarding-pass', { cache: 'no-store' })
        if (!res.ok) throw new Error(String(res.status))
        const next = (await res.json()) as BoardingPassAnswer
        if (!over) setAnswer(next)
      } catch {
        if (!over) timer = setTimeout(load, RETRY_MS)
      }
    }
    void load()
    return () => {
      over = true
      clearTimeout(timer)
    }
  }, [wanted, answer])

  const simulated = trip?.simulated ?? open?.simulated ?? false
  const pass = passFor(answer, simulated)
  const due = trip?.here && pass ? trip : null
  useEffect(() => {
    if (!due || shown.has(due.tripKey)) return
    shown.add(due.tripKey)
    setOpen({ route: due.route, simulated: due.simulated })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due?.tripKey])

  useScreenOn(open !== null || (trip !== null && pass !== null && trip.etaSec <= KEEP_ON_SEC))

  return {
    /** Null until the server has answered. */
    status: answer?.status ?? null,
    pass,
    open: pass && open ? open.route : null,
    show: (route: string) => setOpen({ route, simulated }),
    close: () => setOpen(null),
  }
}
