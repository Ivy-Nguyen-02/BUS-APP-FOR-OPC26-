import { useCallback, useEffect, useRef, useState } from 'react'
import * as Location from 'expo-location'
import { Location as Next, LocationProfile } from 'expo-location/next'
import type { WalkFix } from '@/lib/walk'

/** Standing still, the phone may send no new position for a while. */
const FRESH_MS = 60_000
const COMPASS_FRESH_MS = 5000
/** Slower than this, the course a GPS reports means nothing. */
const WALKING_M_S = 0.6

/** The rider's position step by step, for directions on foot; the one in location.tsx only moves every 40 metres. */
export function useWalkFix(active: boolean) {
  const [fix, setFix] = useState<WalkFix | null>(null)
  const heading = useRef<{ degrees: number; at: number } | null>(null)
  useEffect(() => {
    if (!active) return setFix(null)
    let cancelled = false
    let stale: ReturnType<typeof setTimeout> | undefined
    const subscriptions: { remove: () => void }[] = []
    const keep = (subscription: { remove: () => void }) => {
      if (cancelled) subscription.remove()
      else subscriptions.push(subscription)
    }
    async function follow() {
      const { granted } = await Location.getForegroundPermissionsAsync()
      if (!granted || cancelled) return
      // Every two seconds. The older API stops when the screen goes off, also during a trip (trip-service.ts).
      const watch = Next.watchPosition({
        profile: LocationProfile.OTHER_NAVIGATION,
        onPosition: ({ coordinates, horizontalAccuracy, speed, heading }) => {
          if (cancelled) return
          clearTimeout(stale)
          stale = setTimeout(() => setFix(null), FRESH_MS)
          const moving = (speed ?? 0) >= WALKING_M_S && heading !== null && heading >= 0
          setFix({ position: [coordinates.latitude, coordinates.longitude], accuracy: horizontalAccuracy ?? 100, course: moving ? heading : null })
        },
      })
      keep({ remove: () => watch.dispose() })
      keep(
        await Location.watchHeadingAsync(({ trueHeading, magHeading, accuracy }) => {
          // 0: the compass needs to be calibrated.
          if (accuracy > 0) heading.current = { degrees: trueHeading >= 0 ? trueHeading : magHeading, at: Date.now() }
        }),
      )
    }
    // Without GPS or a compass the trip is still guided, only not the walk.
    follow().catch(() => {})
    return () => {
      cancelled = true
      clearTimeout(stale)
      for (const subscription of subscriptions) subscription.remove()
    }
  }, [active])
  const compass = useCallback(() => (heading.current && Date.now() - heading.current.at < COMPASS_FRESH_MS ? heading.current.degrees : null), [])
  return { fix, compass }
}
