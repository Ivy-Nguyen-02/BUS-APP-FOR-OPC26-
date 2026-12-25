'use client'

import { useEffect, useMemo, useState } from 'react'
import { prepareLine, withCityFeed, type PreparedLine, type StationData } from './live-arrivals'
import { useCityFeeds } from './use-city-feeds'

export type LoadedStation = { station: StationData; lines: PreparedLine[]; /** The lines run on real buses, not the simulation. */ real: boolean }

const NO_IDS: readonly string[] = []

/**
 * Loads stops with the routes calling there from /api/stops/<id> and prepares their lines.
 * With `city`, stops where the city reports real buses use those instead of the simulation.
 * With `all`, every route of a stop is loaded, not just the first few.
 * `ids` must be a stable array (a constant or memoised). Stops still loading or unknown are absent.
 */
export function useStations(ids: readonly string[], { city = false, all = false } = {}): Record<string, LoadedStation> {
  const [data, setData] = useState<Record<string, StationData>>({})

  useEffect(() => {
    const controller = new AbortController()
    for (const id of ids) {
      fetch(`/api/stops/${encodeURIComponent(id)}${all ? '?all=1' : ''}`, { signal: controller.signal })
        .then((res) => (res.ok ? (res.json() as Promise<StationData>) : null))
        .then((station) => {
          if (station) setData((prev) => ({ ...prev, [id]: station }))
        })
        .catch(() => {})
    }
    return () => controller.abort()
  }, [ids, all])

  const feeds = useCityFeeds(city ? ids : NO_IDS)
  const prepared = useMemo(() => Object.entries(data).map(([id, station]) => ({ id, station, lines: station.lines.map(prepareLine) })), [data])
  return useMemo(
    () => Object.fromEntries(prepared.map(({ id, station, lines }) => [id, { station, ...withCityFeed(lines, id, feeds[id]) }])),
    [prepared, feeds],
  )
}
