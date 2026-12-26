import { useCallback, useSyncExternalStore } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Trip } from '@/lib/bus-data'
import type { SpeechRate } from '@/lib/speech-text'

type Loader = () => Promise<void>
const loaders: Loader[] = []

/**
 * A value kept on the device, with the same keys as the web app's localStorage.
 * Reads are instant: everything is loaded once by loadStores() before the first screen.
 */
function createStore<T>(key: string, fallback: T) {
  let value = fallback
  const listeners = new Set<() => void>()
  loaders.push(async () => {
    try {
      const raw = await AsyncStorage.getItem(key)
      if (raw !== null) value = JSON.parse(raw) as T
    } catch {
      // Unreadable: start from the default.
    }
  })
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  const get = () => value
  const set = (next: T) => {
    value = next
    listeners.forEach((listener) => listener())
    AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {})
  }
  function useStore() {
    const current = useSyncExternalStore(subscribe, get)
    return [current, useCallback((next: T) => set(next), [])] as const
  }
  return { get, set, use: useStore }
}

export async function loadStores() {
  await Promise.all(loaders.map((load) => load()))
}

export type EmergencyContact = { name: string; phone: string }
export type AssistanceRequestRef = { id: number; token: string; stopId: string; stopName: string; routeNumber: string; createdAt: string }

/** Null until the rider chooses. */
const accessibilityMode = createStore<boolean | null>('smartbus:a11y-mode', null)
export function useAccessibilityMode() {
  const [mode, setMode] = accessibilityMode.use()
  return [mode ?? false, setMode] as const
}
export const inAccessibilityMode = () => accessibilityMode.get() ?? false
/** Someone who uses TalkBack gets the spoken mode at once, without having to find the switch first. */
export function preferAccessibility() {
  if (accessibilityMode.get() === null) accessibilityMode.set(true)
}
export const useSpeechRatePreference = createStore<SpeechRate>('smartbus:speech-rate', 'normal').use
export const useSavedTrips = createStore<Trip[]>('smartbus:saved-trips', []).use
export const useEmergencyContact = createStore<EmergencyContact | null>('smartbus:emergency-contact', null).use
/** A place near the rider's home, as they named it. */
export const useHomePlace = createStore<string | null>('smartbus:home-place', null).use
/** When this phone last refused to listen all the time, in ms. */
export const micClosedStore = createStore<number>('smartbus:mic-closed', 0)
export const useFavoriteRoutes = createStore<string[]>('smartbus:favorite-routes', ['08', '19']).use
export const useAssistanceRequest = createStore<AssistanceRequestRef | null>('smartbus:assistance-request', null).use
/** Server address typed in the app; null uses the one built in. */
export const serverUrlStore = createStore<string | null>('smartbus:server-url', null)
