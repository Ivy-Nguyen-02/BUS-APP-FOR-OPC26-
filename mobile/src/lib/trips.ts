import { findTripForPlace, type LatLng, type Trip } from '@/lib/bus-data'
import type { StationData } from '@/lib/live-arrivals'
import { minutesLabel, planToTrip } from '@/lib/plan-format'
import type { PlanResult } from '@/lib/plan-types'
import { api } from './api'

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

/** The trip to a place by name. Offline it falls back to the trips kept in the app. */
export async function findTripTo(place: string, origin: Origin): Promise<TripAnswer> {
  const name = place.trim()
  try {
    const res = await api(`/api/plan?from=${origin.position.join(',')}&toq=${encodeURIComponent(name)}`)
    if (res.ok) return answer((await res.json()) as PlanResult)
    if (res.status !== 404) throw new Error(String(res.status))
  } catch {
    const known = findTripForPlace(name)
    return known ? { trip: fromHere(known, origin) } : { trip: null, message: 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.' }
  }
  return {
    trip: null,
    message: `Chưa tìm được lộ trình đến ${name}. Hãy thử tên một trạm, bến xe, trường, bệnh viện hoặc chợ, ví dụ: chợ Bến Thành, bệnh viện Chợ Rẫy.`,
  }
}

/** A favourite trip, planned again from where the rider is now: the stop to board at may be another one. */
export async function tripFromHere(trip: Trip, origin: Origin): Promise<TripAnswer> {
  if (origin.source === 'sample') return { trip }
  const end = trip.legs?.at(-1)
  if (!end?.toStopId) return { trip }
  try {
    const stop = await api(`/api/stops/${encodeURIComponent(end.toStopId)}`)
    if (!stop.ok) throw new Error(String(stop.status))
    const { position } = (await stop.json()) as StationData
    const res = await api(`/api/plan?from=${origin.position.join(',')}&to=${position.join(',')}&toName=${encodeURIComponent(end.toStopName ?? trip.destination)}`)
    if (!res.ok) throw new Error(String(res.status))
    const found = answer((await res.json()) as PlanResult)
    return found.trip ? { trip: { ...found.trip, id: trip.id, name: trip.name } } : found
  } catch {
    return { trip: withoutWalkDistance(trip) }
  }
}

/** Two trips are the same favourite when they go to the same place, wherever they start. */
export const sameTrip = (a: Trip, b: Trip) => a.name === b.name && a.legs?.at(-1)?.toStopId === b.legs?.at(-1)?.toStopId
