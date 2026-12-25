import { USER_LOCATION, findTripForPlace, type Trip } from './bus-data'
import { planToTrip } from './plan-format'
import type { PlanResult } from './plan-types'

/**
 * The trip to a place by name, for the voice guide. Asks the planner, which knows every stop
 * in the database; offline it falls back to the trips kept in the app. Null when neither knows the place.
 */
export async function findTripTo(place: string): Promise<Trip | null> {
  const name = place.trim()
  if (!name) return null
  try {
    const res = await fetch(`/api/plan?from=${USER_LOCATION.join(',')}&toq=${encodeURIComponent(name)}`)
    const trip = res.ok ? planToTrip((await res.json()) as PlanResult) : null
    if (trip) return trip
  } catch {
    // Offline or the server is down.
  }
  return findTripForPlace(name)
}
