'use client'

import { useEffect, useMemo, useState } from 'react'
import { prepareLine, withCityFeed, type PreparedLine, type StationData } from './live-arrivals'
import { PATIENCE_MS, useCityFeeds } from './use-city-feeds'

export type LoadedStation = {
  station: StationData
  lines: PreparedLine[]
  /** The lines run on real buses, not the simulation. */
  real: boolean
  /** The city has not been heard from yet, so `real` may still change; for screens that read their list aloud. */
  pending: boolean
}

const NO_IDS: readonly string[] = []

/**
 * Loads stops with the routes calling there from /api/stops/<id> and prepares their lines.
 * With `city`, stops where the city reports real buses use those instead of the simulation.
 * With `all`, every route of a stop is loaded, not just the first few.
 * With `brief`, only what countdowns need is loaded: for lists, never for drawing buses or roads.
 * `ids` must be a stable array (a constant or memoised). Stops still loading or unknown are absent.
 */
export function useStations(ids: readonly string[], options?: { city?: boolean; all?: boolean; brief?: boolean }): Record<string, LoadedStation> {
  return useStationsState(ids, options).stations
}

const RETRY_MS = 5000
const BRIEF_POLL_MS = 30_000

/** Preparing a line walks its whole road, so it is done once per answer, not again for each stop that comes in. */
const preparedLines = new WeakMap<StationData, PreparedLine[]>()
function linesOf(station: StationData, brief: boolean) {
  // Brief answers come prepared.
  if (brief) return station.lines as unknown as PreparedLine[]
  let lines = preparedLines.get(station)
  if (!lines) preparedLines.set(station, (lines = station.lines.map(prepareLine)))
  return lines
}

/** The same, with the stops that could not be loaded. They are tried again every few seconds. */
export function useStationsState(ids: readonly string[], { city = false, all = false, brief = false } = {}): { stations: Record<string, LoadedStation>; failed: readonly string[] } {
  const [failed, setFailed] = useState<readonly string[]>(NO_IDS)
  const [data, setData] = useState<Record<string, StationData>>({})

  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const missing = new Set<string>()
    function load(id: string) {
      fetch(`/api/stops/${encodeURIComponent(id)}${all ? '?all=1' : brief ? '?brief=1' : ''}`, { signal: controller.signal })
        .then((res) => (res.ok ? (res.json() as Promise<StationData>) : Promise.reject(new Error(String(res.status)))))
        .then((station) => {
          setData((prev) => ({ ...prev, [id]: station }))
          if (missing.delete(id)) setFailed([...missing])
        })
        .catch(() => {
          if (controller.signal.aborted) return
          missing.add(id)
          setFailed([...missing])
          clearTimeout(timer)
          timer = setTimeout(() => missing.forEach(load), RETRY_MS)
        })
    }
    ids.forEach(load)
    return () => {
      controller.abort()
      clearTimeout(timer)
      setFailed(NO_IDS)
    }
  }, [ids, all, brief])

  // A list of stops costs the city one question per stop, so it is refreshed half as often.
  const feeds = useCityFeeds(city ? ids : NO_IDS, brief ? BRIEF_POLL_MS : undefined)
  const prepared = useMemo(() => Object.entries(data).map(([id, station]) => ({ id, station, lines: linesOf(station, brief) })), [data, brief])
  const stations = useMemo(
    () => Object.fromEntries(prepared.map(({ id, station, lines }) => [id, { station, ...withCityFeed(lines, id, feeds[id]), pending: city && feeds[id] === undefined }])),
    [prepared, feeds, city],
  )
  return { stations, failed }
}

/** Leaves out stops still waiting to hear from the city, for a few seconds after `key` (which stops are asked for) changes. */
export function useSettled(stations: Record<string, LoadedStation>, key: string): Record<string, LoadedStation> {
  const [patientFor, setPatientFor] = useState<string | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => setPatientFor(key), PATIENCE_MS)
    return () => clearTimeout(timer)
  }, [key])
  const waiting = patientFor !== key
  return useMemo(() => (waiting ? Object.fromEntries(Object.entries(stations).filter(([, s]) => !s.pending)) : stations), [stations, waiting])
}
