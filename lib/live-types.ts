import type { CrowdLevel } from '@/lib/crowd'

/** Latest camera reading per stop and per bus, as served by /api/live. */
export type LiveStop = {
  waiting: number
  level: CrowdLevel
  cameraBlocked: boolean
  updatedAt: string
}

export type LiveVehicle = {
  plate: string
  routeNumber: string
  passengers: number
  seats: number
  capacity: number
  level: CrowdLevel
  cameraBlocked: boolean
  updatedAt: string
}

export type AssistanceRequestView = {
  id: number
  stopId: string
  stopName: string
  routeNumber: string
  status: 'pending' | 'acknowledged'
  createdAt: string
}

export type LiveSnapshot = {
  generatedAt: string
  stops: Record<string, LiveStop>
  vehicles: Record<string, LiveVehicle>
  /** Only included for a signed-in driver, for their own route. */
  assistance?: AssistanceRequestView[]
  /** Only included for a signed-in driver: latest boarding confirmation per stop on their route. */
  boarding?: Record<string, BoardingEntry>
}

/** How many riders confirmed boarding one bus at one stop. */
export type BoardingEntry = { riders: number; noRiders: boolean }
/** Confirmations at one stop, by trip key. */
export type BoardingMap = Record<string, BoardingEntry>

/** Visually impaired riders waiting at one stop, as sent over /ws and by /api/admin/waiting. */
export type StationWaiting = {
  station_id: string
  name: string
  waiting: number
  buses: { bus_id: string; route_id: string; riders: number; departs_at: string }[]
}
export type WaitingMessage =
  /** Every stop with someone waiting; sent to an admin on connecting. */
  | { type: 'stations'; stations: StationWaiting[] }
  /** The new state of one stop. `waiting` is 0 once nobody waits there. */
  | { type: 'station'; station: StationWaiting }

/** A camera reading older than this is treated as offline. */
export const LIVE_MAX_AGE_SECONDS = 60
