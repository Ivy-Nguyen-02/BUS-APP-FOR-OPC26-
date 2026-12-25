import { ROUTE_08_SEGMENTS, SEGMENTS_PER_LEG, type LatLng } from './bus-data'

/**
 * Route 08 as one continuous polyline. The source geometry is pre-split into
 * SEGMENTS_PER_LEG pieces between consecutive stops, so a stop sits at every
 * SEGMENTS_PER_LEG-th piece boundary.
 */
export const ROUTE_POINTS: LatLng[] = []
/** Index into ROUTE_POINTS for each stop of ROUTE_08_STOPS. */
export const STOP_POINT_INDEX: number[] = [0]

ROUTE_08_SEGMENTS.forEach((piece, i) => {
  piece.forEach((point, j) => {
    if (i > 0 && j === 0) return
    ROUTE_POINTS.push(point)
  })
  if ((i + 1) % SEGMENTS_PER_LEG === 0) STOP_POINT_INDEX.push(ROUTE_POINTS.length - 1)
})

export function distanceMeters(a: LatLng, b: LatLng) {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Metres travelled from the first stop to each point of ROUTE_POINTS. */
export const CUMULATIVE_M: number[] = [0]
for (let i = 1; i < ROUTE_POINTS.length; i++) {
  CUMULATIVE_M.push(CUMULATIVE_M[i - 1] + distanceMeters(ROUTE_POINTS[i - 1], ROUTE_POINTS[i]))
}

export function positionAtMeters(meters: number): LatLng {
  const last = ROUTE_POINTS.length - 1
  if (meters <= 0) return ROUTE_POINTS[0]
  if (meters >= CUMULATIVE_M[last]) return ROUTE_POINTS[last]
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (CUMULATIVE_M[mid] <= meters) lo = mid
    else hi = mid
  }
  const span = CUMULATIVE_M[hi] - CUMULATIVE_M[lo]
  const t = span === 0 ? 0 : (meters - CUMULATIVE_M[lo]) / span
  const a = ROUTE_POINTS[lo]
  const b = ROUTE_POINTS[hi]
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}
