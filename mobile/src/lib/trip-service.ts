import { useEffect, useSyncExternalStore } from 'react'
import { AppRegistry } from 'react-native'
import { requireOptionalNativeModule } from 'expo'
import { Location } from 'expo-location/next'
import { C } from './theme'

/** modules/trip-clock: keeps the app's timers going with the screen off. */
const clock = requireOptionalNativeModule<{ start: () => Promise<void>; stop: () => Promise<void> }>('TripClock')

/** Counts the trips, so what was started for one that is over is stopped again. */
let trip = 0
let wanted = false
/** Ends the empty task that keeps the timers going. */
let end: (() => void) | null = null
const listeners = new Set<() => void>()
function setEnd(next: (() => void) | null) {
  end?.()
  end = next
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

AppRegistry.registerHeadlessTask('TripClock', () => async () => {
  if (wanted) await new Promise<void>(setEnd)
})

// Left over from a trip that ended with the app: expo-location would show its notification again.
void Location.stopBackgroundSession().catch(() => {})

async function start() {
  const mine = ++trip
  wanted = true
  // The one before may still be stopping.
  for (let tries = 0; tries < 5 && mine === trip; tries++) {
    try {
      await Location.ensureBackgroundSessionStarted({
        notificationTitle: 'SmartBus đang theo chuyến đi của bạn',
        notificationBody: 'Chạm để mở lại.',
        notificationColor: parseInt(C.passenger.slice(1), 16),
        stopOnTaskRemoved: true,
      })
      if (mine === trip) await clock?.start()
      return
    } catch {
      // Refused, for example without the location permission: the guide then only works with the screen on.
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
}

function stop() {
  trip++
  wanted = false
  setEnd(null)
  void clock?.stop().catch(() => {})
  void Location.stopBackgroundSession().catch(() => {})
}

/** True while the app goes on with the screen off. */
export const runsWithScreenOff = () => end !== null

/** Goes on guiding with the screen off while `active`. False where the phone does not allow it. */
export function useTripService(active: boolean) {
  useEffect(() => {
    if (!active) return
    void start()
    return stop
  }, [active])
  return useSyncExternalStore(subscribe, runsWithScreenOff)
}
