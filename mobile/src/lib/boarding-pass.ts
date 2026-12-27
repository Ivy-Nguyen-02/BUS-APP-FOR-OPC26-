import { useEffect, useState } from 'react'
import { passFor, type BoardingPassAnswer } from '@/lib/boarding-pass'
import { api } from './api'

const RETRY_MS = 5000

/** Buses the code has opened for, so that it does not come back after being closed. */
const shown = new Set<string>()

/** The signed-in rider's code. The session cookie is shared with the account page inside the app. */
export async function fetchPass(): Promise<BoardingPassAnswer> {
  const res = await api('/api/boarding-pass')
  if (!res.ok) throw new Error(String(res.status))
  return (await res.json()) as BoardingPassAnswer
}

/** The bus the rider said they board, or null. `here` once it is at the stop. */
type Trip = { tripKey: string; route: string; here: boolean; simulated: boolean } | null

/**
 * The rider's QR code, fetched as soon as they say they board a bus and opened when that bus arrives. It is kept in
 * memory only. The web's lib/use-boarding-pass.ts. `version` changes when the rider may have signed in or out.
 */
export function useBoardingPass(trip: Trip, version = 0) {
  const [saved, setSaved] = useState<{ version: number; answer: BoardingPassAnswer } | null>(null)
  /** The route it is open for. */
  const [open, setOpen] = useState<{ route: string; simulated: boolean } | null>(null)
  const answer = saved?.version === version ? saved.answer : null
  const missing = trip !== null && answer === null

  useEffect(() => {
    if (!missing) return
    let over = false
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const next = await fetchPass()
        if (!over) setSaved({ version, answer: next })
      } catch {
        if (!over) timer = setTimeout(load, RETRY_MS)
      }
    }
    void load()
    return () => {
      over = true
      clearTimeout(timer)
    }
  }, [missing, version])

  const simulated = trip?.simulated ?? open?.simulated ?? false
  const pass = passFor(answer, simulated)
  const due = trip?.here && pass ? trip : null
  useEffect(() => {
    if (!due || shown.has(due.tripKey)) return
    shown.add(due.tripKey)
    setOpen({ route: due.route, simulated: due.simulated })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due?.tripKey])

  return {
    /** Null until the server has answered. */
    status: answer?.status ?? null,
    pass,
    open: pass && open ? open.route : null,
    show: (route: string) => setOpen({ route, simulated }),
    close: () => setOpen(null),
  }
}
