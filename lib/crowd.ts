import type { CrowdLevel } from '@/lib/db/schema'

export type { CrowdLevel }

export const CROWD_LABEL: Record<CrowdLevel, string> = {
  low: 'Vắng',
  medium: 'Vừa',
  high: 'Đông',
  overload: 'Quá tải',
}

/** Same thresholds as get_station_density in bus_ai_core/main_station_ai.py. */
export function stationLevel(waiting: number): CrowdLevel {
  if (waiting <= 10) return 'low'
  if (waiting <= 20) return 'medium'
  return 'high'
}

/**
 * Bus load from its capacity. "Available seats" in main_onboard_ai.py is split
 * into low (under half the seats taken) and medium, so riders can tell an empty bus from a full-seated one.
 */
export function busLevel(passengers: number, seats: number, standing: number): CrowdLevel {
  if (passengers > seats + standing) return 'overload'
  if (passengers > seats) return 'high'
  if (passengers > seats / 2) return 'medium'
  return 'low'
}
