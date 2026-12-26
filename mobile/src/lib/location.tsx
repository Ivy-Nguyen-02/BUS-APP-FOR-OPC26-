import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AppState } from 'react-native'
import * as Location from 'expo-location'
import { Location as Next } from 'expo-location/next'
import { USER_LOCATION, type LatLng } from '@/lib/bus-data'
import { distanceMeters } from '@/lib/route-geometry'
import { askPermissions } from './permissions'
import { inAccessibilityMode } from './store'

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
    let giveUp: ReturnType<typeof setTimeout> | undefined
    async function follow() {
      setLocating(true)
      try {
        // The spoken mode asks once, with a warning: Android's question makes no sound.
        if (inAccessibilityMode()) await askPermissions()
        const { granted } = inAccessibilityMode() ? await Location.getForegroundPermissionsAsync() : await Location.requestForegroundPermissionsAsync()
        if (cancelled) return
        if (!granted) return setLocating(false)
        // In the spoken mode askPermissions has seen to it. Asked again only when the rider presses the button.
        if (!inAccessibilityMode() && !(await Location.hasServicesEnabledAsync())) await Next.enableLocationServices().catch(() => {})
        if (cancelled) return
        // Indoors a first fix may never come: stop holding the screen for it.
        giveUp = setTimeout(() => setLocating(false), 12_000)
        const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000, requiredAccuracy: 300 })
        if (last) moved(last)
        const started = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 20, timeInterval: 5000, mayShowUserSettingsDialog: false }, moved)
        if (cancelled) started.remove()
        else subscription = started
      } catch {
        // Location services are off.
        if (!cancelled) setLocating(false)
      }
    }
    void follow()
    return () => {
      cancelled = true
      clearTimeout(giveUp)
      subscription?.remove()
    }
  }, [wanted, attempt])

  // Allowed, or location turned on, in the phone's settings in the meantime.
  const missing = wanted === 'gps' && !locating && gps === null
  useEffect(() => {
    if (!missing) return
    const subscription = AppState.addEventListener('change', async (state) => {
      if (state !== 'active') return
      const { granted } = await Location.getForegroundPermissionsAsync()
      if (granted && (await Location.hasServicesEnabledAsync())) setAttempt((n) => n + 1)
    })
    return () => subscription.remove()
  }, [missing])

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
