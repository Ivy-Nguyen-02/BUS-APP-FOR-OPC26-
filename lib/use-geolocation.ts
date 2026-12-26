'use client'

import { useEffect, useMemo, useState } from 'react'
import type { LatLng } from './bus-data'
import { DEV_LOCATION, useDevLocation } from './dev-location'

/**
 * - pending: waiting for the first fix (or for the permission prompt)
 * - active: receiving fixes
 * - denied: the driver or the browser refused location access
 * - unavailable: the device could not produce a fix
 * - unsupported: no Geolocation API
 * - insecure: page not served over HTTPS/localhost, so browsers block GPS
 */
export type GpsStatus = 'pending' | 'active' | 'denied' | 'unavailable' | 'unsupported' | 'insecure'

export type GpsFix = {
  position: LatLng
  accuracy: number
  /** km/h; from the device when it reports speed, otherwise derived from consecutive fixes. */
  speedKmh: number | null
  heading: number | null
  timestamp: number
}

type GeoState = { status: GpsStatus; fix: GpsFix | null }

const STALE_AFTER_MS = 20_000

function metersBetween(a: LatLng, b: LatLng) {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

function useGps() {
  const [state, setState] = useState<GeoState>({ status: 'pending', fix: null })
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!window.isSecureContext) {
      setState({ status: 'insecure', fix: null })
      return
    }
    if (!('geolocation' in navigator)) {
      setState({ status: 'unsupported', fix: null })
      return
    }

    const watchId = navigator.geolocation.watchPosition(
      (p) => {
        setState((prev) => {
          const position: LatLng = [p.coords.latitude, p.coords.longitude]
          let speedKmh = p.coords.speed != null && p.coords.speed >= 0 ? p.coords.speed * 3.6 : null
          if (speedKmh === null && prev.fix) {
            const seconds = (p.timestamp - prev.fix.timestamp) / 1000
            if (seconds > 0.5) speedKmh = (metersBetween(prev.fix.position, position) / seconds) * 3.6
          }
          return {
            status: 'active',
            fix: {
              position,
              accuracy: p.coords.accuracy,
              speedKmh,
              heading: p.coords.heading != null && !Number.isNaN(p.coords.heading) ? p.coords.heading : null,
              timestamp: p.timestamp,
            },
          }
        })
      },
      (err) => {
        setState((prev) => {
          if (err.code === err.PERMISSION_DENIED) return { status: 'denied', fix: null }
          // A timeout after a good fix keeps the last fix; staleness is shown separately.
          return prev.fix ? prev : { status: 'unavailable', fix: null }
        })
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20_000 },
    )

    const clock = setInterval(() => setNow(Date.now()), 5000)
    return () => {
      navigator.geolocation.clearWatch(watchId)
      clearInterval(clock)
    }
  }, [])

  const stale = state.fix ? now - state.fix.timestamp > STALE_AFTER_MS : false
  return { ...state, stale }
}

/** The GPS, or under `pnpm dev` the position chosen in the test panel. */
function useGpsOrTestPosition(): ReturnType<typeof useGps> {
  const gps = useGps()
  const [position] = useDevLocation()
  const chosen = useMemo<GpsFix | null>(
    () => position && { position, accuracy: 5, speedKmh: null, heading: null, timestamp: Date.now() },
    [position],
  )
  return chosen ? { status: 'active', fix: chosen, stale: false } : gps
}

export const useGeolocation = DEV_LOCATION ? useGpsOrTestPosition : useGps
