// The stops around a rider who cannot see the map, as places to choose from, and the buses that call there.

import { stationArrivals, type Arrival, type PreparedLine } from './live-arrivals'
import { stopLabel } from './plan-format'

type Stop = { id: string; name: string; street?: string | null; meters: number }
/** Stops of the same name: usually the two sides of one street. The bus chosen decides which of them it is. */
export type StopPlace<S extends Stop = Stop> = { name: string; meters: number; stops: S[] }

/** Places this close are all worth a mention; further away only the nearest one is. */
const CHOICE_M = 500
const MAX_PLACES = 4
const MAX_STOPS = 4
const MAX_BUSES = 5

/** The city writes one name in several ways: "BV Trưng Vương", "Bệnh Viện Trưng Vương". */
const sameName = (name: string) =>
  name.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^bv /, 'bệnh viện ').replace(/^đh /, 'đại học ')

export function placesAround<S extends Stop>(stops: S[]): StopPlace<S>[] {
  const places = new Map<string, StopPlace<S>>()
  for (const stop of [...stops].sort((a, b) => a.meters - b.meters)) {
    const name = stopLabel(stop)
    const place = places.get(sameName(name))
    if (!place) places.set(sameName(name), { name, meters: stop.meters, stops: [stop] })
    else if (stop.meters <= CHOICE_M && place.stops.length < MAX_STOPS) place.stops.push(stop)
  }
  return [...places.values()].filter((p, i) => i === 0 || p.meters <= CHOICE_M).slice(0, MAX_PLACES)
}

type Loaded = { lines: PreparedLine[]; real: boolean; pending: boolean }
export type PlaceArrival<S extends Stop = Stop> = Arrival & { stop: S }

export type PlaceBuses<S extends Stop = Stop> = {
  real: boolean
  buses: PlaceArrival<S>[]
  /** With the ones too far off to be listed, which can still be asked for by number. */
  all: PlaceArrival<S>[]
}
/** The next bus of every line at the place, soonest first. Null until all its stops are known, or have failed. */
export function placeArrivals<S extends Stop>(place: StopPlace<S>, stations: Record<string, Loaded | undefined>, failed: (id: string) => boolean, now: number): PlaceBuses<S> | null {
  const known = place.stops.filter((s) => stations[s.id])
  // Real and simulated buses are never mixed: the rider is told once which of the two the whole list is.
  const real = known.some((s) => stations[s.id]!.real)
  const loaded = known.filter((s) => stations[s.id]!.real === real)
  if (!loaded.length || place.stops.some((s) => (stations[s.id] ? stations[s.id]!.pending : !failed(s.id)))) return null
  const buses = new Map<string, PlaceArrival<S>>()
  // Nearest stop first: a line that calls at two of them is taken at the nearer one.
  for (const stop of loaded) for (const a of stationArrivals(stations[stop.id]!.lines, stop.id, now)) if (!buses.has(a.lineKey)) buses.set(a.lineKey, { ...a, stop })
  const all = [...buses.values()].sort((a, b) => a.etaSec - b.etaSec)
  return { real, buses: all.slice(0, MAX_BUSES), all }
}
