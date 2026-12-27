import type { Trip } from '@/lib/bus-data'
import * as plan from '@/lib/plan-client'
import { api } from './api'

export { sameTrip, type Origin, type TripAnswer } from '@/lib/plan-client'

export const findTripTo = (place: string, origin: plan.Origin, sure = true) => plan.findTripTo(api, place, origin, sure)
export const tripFromHere = (trip: Trip, origin: plan.Origin) => plan.tripFromHere(api, trip, origin)
