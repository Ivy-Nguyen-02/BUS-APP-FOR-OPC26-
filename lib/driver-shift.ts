'use client'

import { useCallback } from 'react'
import { createPersistentStore } from './persistent-store'
import type { RosterSlot } from './shift-roster'

export type Shift = {
  id: string
  route: string
  vehicle: string
  startedAt: string
  endedAt: string | null
  /** From the roster slot the driver picked; absent on shifts recorded before slots existed. */
  slotId?: string
  slotLabel?: string
  plannedStart?: string
  plannedEnd?: string
}

type ShiftState = { current: Shift | null; history: Shift[] }

const EMPTY: ShiftState = { current: null, history: [] }
const MAX_HISTORY = 200

// Prototype: shifts live on this device until the backend has a shift table.
const useShiftStore = createPersistentStore<ShiftState>('smartbus:driver-shifts', EMPTY)

export function useDriverShifts() {
  const [state, setState] = useShiftStore()

  const startShift = useCallback(
    (slot: RosterSlot) => {
      if (state.current) return
      setState({
        ...state,
        current: {
          id: `ca-${Date.now().toString(36)}`,
          route: slot.route,
          vehicle: slot.vehicle,
          startedAt: new Date().toISOString(),
          endedAt: null,
          slotId: slot.id,
          slotLabel: slot.label,
          plannedStart: slot.plannedStart,
          plannedEnd: slot.plannedEnd,
        },
      })
    },
    [state, setState],
  )

  const endShift = useCallback(() => {
    if (!state.current) return
    const finished = { ...state.current, endedAt: new Date().toISOString() }
    setState({ current: null, history: [finished, ...state.history].slice(0, MAX_HISTORY) })
  }, [state, setState])

  return { current: state.current, history: state.history, startShift, endShift }
}

export function shiftDurationMs(shift: Shift, now: number = Date.now()) {
  const end = shift.endedAt ? new Date(shift.endedAt).getTime() : now
  return Math.max(0, end - new Date(shift.startedAt).getTime())
}

export function formatDuration(ms: number) {
  const totalMinutes = Math.floor(ms / 60000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return hours > 0 ? `${hours} giờ ${minutes} phút` : `${minutes} phút`
}
