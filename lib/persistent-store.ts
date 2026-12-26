'use client'

import { useCallback, useSyncExternalStore } from 'react'

type Listener = () => void

/**
 * Device-level preferences (accessibility mode, emergency contact) are kept on
 * the device so they work instantly and offline for visually impaired riders.
 */
export function createPersistentStore<T>(key: string, fallback: T) {
  const listeners = new Set<Listener>()
  let cachedRaw: string | null | undefined
  let cachedValue: T = fallback

  function read(): T {
    const raw = window.localStorage.getItem(key)
    if (raw === cachedRaw) return cachedValue
    cachedRaw = raw
    if (raw === null) {
      cachedValue = fallback
    } else {
      try {
        cachedValue = JSON.parse(raw) as T
      } catch {
        cachedValue = fallback
      }
    }
    return cachedValue
  }

  function subscribe(listener: Listener) {
    listeners.add(listener)
    const onStorage = (event: StorageEvent) => {
      if (event.key === key) listener()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', onStorage)
    }
  }

  function write(next: T) {
    window.localStorage.setItem(key, JSON.stringify(next))
    listeners.forEach((listener) => listener())
  }

  return function usePersistentValue() {
    const value = useSyncExternalStore(subscribe, read, () => fallback)
    const setValue = useCallback((next: T) => write(next), [])
    return [value, setValue] as const
  }
}

export type EmergencyContact = { name: string; phone: string }

/** How fast the voice guide reads: 'slow' | 'normal' | 'fast'. */
export const useSpeechRatePreference = createPersistentStore<'slow' | 'normal' | 'fast'>('smartbus:speech-rate', 'normal')

/** Trips the rider saved from the voice guide, shown after the built-in favourites. */
export const useSavedTrips = createPersistentStore<import('./bus-data').Trip[]>('smartbus:saved-trips', [])

const useStoredAccessibilityMode = createPersistentStore<boolean>('smartbus:a11y-mode', false)

/** Copied into a cookie, so that the server already sends the right screen. */
const A11Y_COOKIE = 'smartbus_a11y'
export const rememberAccessibilityMode = (on: boolean) => {
  document.cookie = `${A11Y_COOKIE}=${on ? 1 : 0}; path=/; max-age=31536000; samesite=lax`
}

export function useAccessibilityMode() {
  const [on, setOn] = useStoredAccessibilityMode()
  const set = useCallback(
    (next: boolean) => {
      rememberAccessibilityMode(next)
      setOn(next)
    },
    [setOn],
  )
  return [on, set] as const
}
export const useEmergencyContact = createPersistentStore<EmergencyContact | null>(
  'smartbus:emergency-contact',
  null,
)
const DEFAULT_FAVORITE_ROUTES: string[] = ['08', '19']
export const useFavoriteRoutes = createPersistentStore<string[]>(
  'smartbus:favorite-routes',
  DEFAULT_FAVORITE_ROUTES,
)

/** A place near the rider's home, as they named it; it never leaves the device except to look up the way. */
export const useHomePlace = createPersistentStore<string | null>('smartbus:home-place', null)

/** The boarding-help request this device sent, kept so it survives reloads. */
export type AssistanceRequestRef = {
  id: number
  token: string
  stopId: string
  stopName: string
  routeNumber: string
  createdAt: string
}
export const useAssistanceRequest = createPersistentStore<AssistanceRequestRef | null>(
  'smartbus:assistance-request',
  null,
)
