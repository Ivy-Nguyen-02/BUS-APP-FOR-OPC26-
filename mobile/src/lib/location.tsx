import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import * as Location from 'expo-location'
import { USER_LOCATION, type LatLng } from '@/lib/bus-data'
import { distanceMeters } from '@/lib/route-geometry'

/** Nearby stops and trips are looked up again only after moving this far. */
const MOVE_M = 40

export type RiderLocation = {
  position: LatLng
  /** 'sample' is the fixed demo point near ĐH Bách Khoa, used without GPS or when chosen. */
  source: 'gps' | 'sample'
  /** Still waiting for permission or the first fix. */
  locating: boolean
  useSample: () => void
  useGps: () => void
}

const LocationContext = createContext<RiderLocation | null>(null)

export function useRiderLocation() {
  const value = use(LocationContext)
  if (!value) throw new Error('useRiderLocation outside LocationProvider')
  return value
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const [wanted, setWanted] = useState<'gps' | 'sample'>('gps')
  const [attempt, setAttempt] = useState(0)
  const [gps, setGps] = useState<LatLng | null>(null)
  const [locating, setLocating] = useState(true)

  useEffect(() => {
    if (wanted !== 'gps') return
    let cancelled = false
    let subscription: Location.LocationSubscription | undefined
    const moved = ({ coords }: Location.LocationObject) => {
      if (cancelled) return
      const next: LatLng = [coords.latitude, coords.longitude]
      setGps((previous) => (previous && distanceMeters(previous, next) < MOVE_M ? previous : next))
      setLocating(false)
    }
    async function follow() {
      setLocating(true)
      try {
        const { granted } = await Location.requestForegroundPermissionsAsync()
        if (!granted || cancelled) return setLocating(false)
        const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000, requiredAccuracy: 300 })
        if (last) moved(last)
        const started = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 20, timeInterval: 5000 }, moved)
        if (cancelled) started.remove()
        else subscription = started
      } catch {
        // Location services are off.
        if (!cancelled) setLocating(false)
      }
    }
    void follow()
    // Indoors a first fix may never come: stop holding the screen for it.
    const giveUp = setTimeout(() => !cancelled && setLocating(false), 12_000)
    return () => {
      cancelled = true
      clearTimeout(giveUp)
      subscription?.remove()
    }
  }, [wanted, attempt])

  const useSample = useCallback(() => {
    setWanted('sample')
    setLocating(false)
  }, [])
  const useGps = useCallback(() => {
    setWanted('gps')
    setAttempt((n) => n + 1)
  }, [])

  const value = useMemo<RiderLocation>(() => {
    const real = wanted === 'gps' && gps !== null
    return { position: real ? gps : USER_LOCATION, source: real ? 'gps' : 'sample', locating, useSample, useGps }
  }, [wanted, gps, locating, useSample, useGps])

  return <LocationContext value={value}>{children}</LocationContext>
}
