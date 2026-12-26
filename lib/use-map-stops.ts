'use client'

import { useEffect, useMemo, useState } from 'react'
import type { BoxStop, MapBox } from './plan-types'

/** What the map shows right now. */
export type MapView = MapBox & { zoom: number }

/** Further out than this the stops would cover the map, so none are shown. */
export const STOPS_MIN_ZOOM = 16

/** Areas are asked for in steps of this many degrees (about 1 km), so small drags need no new request. */
const STEP = 0.01
const snap = (v: number, round: (n: number) => number) => (round(v / STEP) * STEP).toFixed(2)

const inside = ([lat, lng]: BoxStop['position'], b: MapBox) => lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east

/** Every stop on the part of the map in view, following it as it is dragged and zoomed. */
export function useMapStops(view: MapView | null): { stops: BoxStop[] | null; tooFar: boolean; failed: boolean } {
  const tooFar = view !== null && view.zoom < STOPS_MIN_ZOOM
  const box = view && !tooFar ? [snap(view.south, Math.floor), snap(view.west, Math.floor), snap(view.north, Math.ceil), snap(view.east, Math.ceil)].join(',') : null
  const [found, setFound] = useState<BoxStop[] | null>(null)
  const [failedBox, setFailedBox] = useState<string | null>(null)

  useEffect(() => {
    if (!box) return
    const controller = new AbortController()
    fetch(`/api/stops?box=${box}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<BoxStop[]>) : Promise.reject(new Error(String(res.status)))))
      .then((list) => {
        setFound(list)
        setFailedBox(null)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedBox(box)
      })
    return () => controller.abort()
  }, [box])

  // Until the new area has loaded, the stops both areas share stay in place.
  const stops = useMemo(() => {
    if (!view || tooFar) return view ? [] : null
    return found && found.filter((s) => inside(s.position, view))
  }, [found, view, tooFar])
  return { stops, tooFar, failed: box !== null && failedBox === box }
}
