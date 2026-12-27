import { findTripForPlace, type LatLng, type Trip } from './bus-data'
import { SAY } from './guide-script'
import type { StationData } from './live-arrivals'
import { minutesLabel, planToTrip } from './plan-format'
import type { PlanResult } from './plan-types'

export type Origin = { position: LatLng; source: 'gps' | 'sample' }
/** A trip to follow, or the sentence that tells the rider why there is none. */
export type TripAnswer = { trip: Trip } | { trip: null; message: string }

function answer(result: PlanResult): TripAnswer {
  const trip = planToTrip(result)
  if (trip) return { trip }
  if (result.walkOnlyMinutes !== null) return { trip: null, message: `${result.to.name} ở gần bạn, đi bộ khoảng ${minutesLabel(result.walkOnlyMinutes)}.` }
  return { trip: null, message: result.message ?? `Chưa có xe buýt phù hợp đến ${result.to.name}.` }
}

/**
 * Trips kept in the app begin with a walk measured from the demo point. From anywhere else that
 * distance is wrong, so only the stop to go to is said.
 */
function withoutWalkDistance(trip: Trip): Trip {
  return { ...trip, steps: trip.steps.map((s, i) => (i === 0 && s.kind === 'walk' ? { ...s, text: s.text.replace(/^Đi bộ (khoảng )?[\d.,]+ (mét|km) đến/, 'Đến') } : s)) }
}

const fromHere = (trip: Trip, origin: Origin) => (origin.source === 'gps' ? withoutWalkDistance(trip) : trip)

type Request = (path: string, init?: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>

/** Asked in the body: the address of a request is kept in logs, and this says where the rider is and wants to go. */
const askPlan = (request: Request, from: LatLng, to: Record<string, string>) =>
  request('/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: from.join(','), ...to }) })

/** The trip to a place by name or address, asked with `request`. `sure` is false when the words may not have been meant for the app. Offline it falls back to the trips kept in the app. */
export async function findTripTo(request: Request, place: string, origin: Origin, sure = true): Promise<TripAnswer> {
  const name = place.trim()
  try {
    const res = await askPlan(request, origin.position, { toq: name, sure: sure ? '1' : '0' })
    if (res.ok) return answer((await res.json()) as PlanResult)
    if (res.status !== 404) throw new Error(String(res.status))
  } catch {
    const known = findTripForPlace(name)
    return known ? { trip: fromHere(known, origin) } : { trip: null, message: SAY.offline }
  }
  return {
    trip: null,
    message: SAY.notFound(name),
  }
}

/** A favourite trip, planned again from where the rider is now: the stop to board at may be another one. */
export async function tripFromHere(request: Request, trip: Trip, origin: Origin): Promise<TripAnswer> {
  if (origin.source === 'sample') return { trip }
  const end = trip.legs?.at(-1)
  if (!end?.toStopId) return { trip }
  try {
    const stop = await request(`/api/stops/${encodeURIComponent(end.toStopId)}`)
    if (!stop.ok) throw new Error(String(stop.status))
    const { position } = (await stop.json()) as StationData
    const res = await askPlan(request, origin.position, { to: position.join(','), toName: end.toStopName ?? trip.destination })
    if (!res.ok) throw new Error(String(res.status))
    const found = answer((await res.json()) as PlanResult)
    return found.trip ? { trip: { ...found.trip, id: trip.id, name: trip.name } } : found
  } catch {
    return { trip: withoutWalkDistance(trip) }
  }
}

/** Two trips are the same favourite when they go to the same place, wherever they start. */
export const sameTrip = (a: Trip, b: Trip) => a.name === b.name && a.legs?.at(-1)?.toStopId === b.legs?.at(-1)?.toStopId
