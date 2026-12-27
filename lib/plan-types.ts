import type { LatLng } from './bus-data'

/** A destination or origin the planner understands: a place, an address, a street or a named cluster of stops. */
export type Place = {
  name: string
  /** Its address, or how close to the address asked for it is. */
  detail: string | null
  position: LatLng
  /** What it is, in words for the rider: "Chùa", "Địa chỉ". */
  kind?: string
  /** The closest stop, unless it is one itself. */
  stop?: { name: string; meters: number }
  /** What a rider who cannot see the screen has to be told about this answer. */
  note?: string
}

export type PlanStop = { id: string; name: string; street: string | null; position: LatLng }

/** A stop near the rider, as served by /api/stops?near=. */
export type NearStop = PlanStop & { meters: number }

/** A map area in degrees. */
export type MapBox = { south: number; west: number; north: number; east: number }

/** A stop on the map, as served by /api/stops?box=. */
export type BoxStop = Pick<PlanStop, 'id' | 'name' | 'position'>

export type PlanLeg = {
  route: string
  direction: number
  headsign: string
  color: string | null
  from: PlanStop
  to: PlanStop
  /** Stops ridden, counting the one where the rider gets off. */
  stopCount: number
  rideMinutes: number
  /** Average wait for this bus, from the route's headway. */
  waitMinutes: number
  fareVnd: number | null
  /** The stops ridden, in order, for drawing the leg on the map. */
  path: LatLng[]
}

export type PlanOption = {
  id: string
  legs: PlanLeg[]
  /** Metres on foot: to the first stop, between buses (0 when there is one bus), from the last stop. */
  walkMeters: [start: number, transfer: number, end: number]
  walkMinutes: number
  totalMinutes: number
  /** Null when a leg's fare is not in the data. */
  fareVnd: number | null
}

export type PlanResult = {
  from: Place
  to: Place
  options: PlanOption[]
  /** Set when the trip is short enough to walk. */
  walkOnlyMinutes: number | null
  /** The stops closest to the destination, nearest first. */
  stopsNearby?: NearStop[]
  /** Why there are no options, in words for the rider. */
  message?: string
}
