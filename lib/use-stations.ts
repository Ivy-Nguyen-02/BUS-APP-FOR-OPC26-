'use client'

import { useEffect, useMemo, useState } from 'react'
import { prepareLine, type PreparedLine, type StationData } from './live-arrivals'

export type LoadedStation = { station: StationData; lines: PreparedLine[] }

/**
 * Loads stops with the routes calling there from /api/stops/<id> and prepares their lines.
 * `ids` must be a stable array (a constant or memoised). Stops still loading or unknown are absent.
 */
export function useStations(ids: readonly string[]): Record<string, LoadedStation> {
  const [data, setData] = useState<Record<string, StationData>>({})

  useEffect(() => {
    const controller = new AbortController()
    for (const id of ids) {
      fetch(`/api/stops/${encodeURIComponent(id)}`, { signal: controller.signal })
        .then((res) => (res.ok ? (res.json() as Promise<StationData>) : null))
        .then((station) => {
          if (station) setData((prev) => ({ ...prev, [id]: station }))
        })
        .catch(() => {})
    }
    return () => controller.abort()
  }, [ids])

  return useMemo(
    () => Object.fromEntries(Object.entries(data).map(([id, station]) => [id, { station, lines: station.lines.map(prepareLine) }])),
    [data],
  )
}
