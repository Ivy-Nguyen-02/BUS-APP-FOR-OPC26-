import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, BackHandler, Keyboard } from 'react-native'
import { dropOldFeeds, mergeCityFeeds, prepareLine, withCityFeed, type CityFeeds, type PreparedLine, type StationData } from '@/lib/live-arrivals'
import type { BoardingEntry, BoardingMap, LiveSnapshot } from '@/lib/live-types'
import type { NearStop } from '@/lib/plan-types'
import { api } from './api'
import { useRiderLocation } from './location'
import { runsWithScreenOff } from './trip-service'

const POLL_MS = 3000
const CITY_POLL_MS = 15_000
/** What could not be loaded is tried again this often: a rider who cannot see does not find the button for it. */
const RETRY_MS = 5000

/** Current time in ms, refreshed on an interval. */
export function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

/** GETs JSON whenever `path` changes. Null path: nothing to load. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; failed: boolean }>({ path: null, data: null, failed: false })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api(path, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status))
        const data = (await res.json()) as T
        if (!controller.signal.aborted) setState({ path, data, failed: false })
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ path, data: null, failed: true })
      })
    return () => controller.abort()
  }, [path, attempt])
  useEffect(() => {
    if (!state.failed || state.path !== path) return
    const timer = setTimeout(() => setAttempt((n) => n + 1), RETRY_MS)
    return () => clearTimeout(timer)
  }, [state, path])
  const retry = useCallback(() => {
    setState({ path: null, data: null, failed: false })
    setAttempt((n) => n + 1)
  }, [])
  const ready = state.path === path
  return { data: ready ? state.data : null, failed: ready && state.failed, retry }
}

/** The stops closest to the rider where a bus can be boarded. */
export function useNearStops(limit = 3) {
  const { position, locating } = useRiderLocation()
  return useApi<NearStop[]>(locating ? null : `/api/stops?near=${position.join(',')}&limit=${limit}`)
}

export type LoadedStation = {
  station: StationData
  lines: PreparedLine[]
  /** The lines run on real buses, not the simulation. */
  real: boolean
  /** The city has not been heard from yet, so `real` may still change; for screens that read their list aloud. */
  pending: boolean
}

const NO_IDS: readonly string[] = []

/**
 * Stops with the routes calling there. `ids` must be a stable array. Stops still loading are absent.
 * With `city`, stops where the city reports real buses use those instead of the simulation.
 */
export function useStations(ids: readonly string[], { city = false } = {}) {
  const [data, setData] = useState<Record<string, { station: StationData; lines: PreparedLine[] }>>({})
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const missing = new Set<string>()
    function load(id: string) {
      api(`/api/stops/${encodeURIComponent(id)}`, { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(String(res.status))
          const station = (await res.json()) as StationData
          const loaded = { station, lines: station.lines.map(prepareLine) }
          if (controller.signal.aborted) return
          setData((previous) => ({ ...previous, [id]: loaded }))
          missing.delete(id)
          setFailed(missing.size > 0)
        })
        .catch(() => {
          if (controller.signal.aborted) return
          missing.add(id)
          setFailed(true)
          clearTimeout(timer)
          timer = setTimeout(() => missing.forEach(load), RETRY_MS)
        })
    }
    ids.forEach(load)
    return () => {
      controller.abort()
      clearTimeout(timer)
      setFailed(false)
    }
  }, [ids, attempt])
  const feeds = useCityFeeds(city ? ids : NO_IDS)
  const stations = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(data).map(([id, { station, lines }]): [string, LoadedStation] => [id, { station, ...withCityFeed(lines, id, feeds[id]), pending: city && feeds[id] === undefined }]),
      ),
    [data, feeds, city],
  )
  return { stations, failed, retry: useCallback(() => setAttempt((n) => n + 1), []) }
}

/** Runs `poll` now, every 3 seconds (or `everyMs`), and when the app comes back to the front; in the background only during a trip. */
function usePolling(poll: () => Promise<void>, everyMs = POLL_MS) {
  useEffect(() => {
    const run = () => {
      if (AppState.currentState !== 'background' || runsWithScreenOff()) void poll()
    }
    run()
    const id = setInterval(run, everyMs)
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && run())
    return () => {
      clearInterval(id)
      subscription.remove()
    }
  }, [poll, everyMs])
}

/** Real buses heading for each of `ids` (a stable array), through our own server. The web's lib/use-city-feeds.ts. */
export function useCityFeeds(ids: readonly string[]): CityFeeds {
  const [feeds, setFeeds] = useState<CityFeeds>({})
  /** The latest request: an answer to an older one is ignored. */
  const latest = useRef(0)
  usePolling(
    useCallback(async () => {
      const mine = ++latest.current
      if (ids.length === 0) return
      setFeeds((previous) => dropOldFeeds(previous, Date.now()))
      let answer: CityFeeds | null = null
      try {
        const res = await api(`/api/arrivals?stops=${ids.map(encodeURIComponent).join(',')}`)
        if (res.ok) answer = (await res.json()) as CityFeeds
      } catch {
        // Offline: the last answer is kept for a while, then the simulation takes over.
      }
      if (mine === latest.current) setFeeds((previous) => mergeCityFeeds(previous, ids, answer, Date.now()))
    }, [ids]),
    CITY_POLL_MS,
  )
  return feeds
}

/** Latest camera readings; the last good ones are kept while offline. */
export function useLiveStatus() {
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null)
  usePolling(
    useCallback(async () => {
      try {
        const res = await api('/api/live')
        if (res.ok) setSnapshot((await res.json()) as LiveSnapshot)
      } catch {
        // Offline.
      }
    }, []),
  )
  return snapshot
}

const NONE: BoardingEntry = { riders: 0, noRiders: false }

/** Tells the driver and the station board who boards which bus at a stop, and reads what others said. */
export function useBoarding(stopId: string) {
  const [map, setMap] = useState<BoardingMap>({})
  usePolling(
    useCallback(async () => {
      if (!stopId) return
      try {
        const res = await api(`/api/boarding?stop=${encodeURIComponent(stopId)}`)
        if (res.ok) setMap((await res.json()) as BoardingMap)
      } catch {
        // Offline.
      }
    }, [stopId]),
  )
  /** Returns false when the server did not accept the confirmation. */
  const send = useCallback(
    async (routeNumber: string, tripKey: string, action: 'board' | 'unboard' | 'none') => {
      try {
        const res = await api('/api/boarding', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stopId, routeNumber, tripKey, action }),
        })
        if (!res.ok) return false
        setMap((await res.json()) as BoardingMap)
        return true
      } catch {
        return false
      }
    },
    [stopId],
  )
  /** For the mode for visually impaired riders: also tells the admin page and the device at the stop. */
  const confirm = useCallback(
    async (routeNumber: string, tripKey: string, confirmed: boolean, method: 'voice' | 'button') => {
      try {
        const res = await api('/api/boarding/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ station_id: stopId, route_id: routeNumber, bus_id: tripKey, confirmed, method, timestamp: new Date().toISOString() }),
        })
        return res.ok
      } catch {
        return false
      }
    },
    [stopId],
  )
  return useMemo(() => ({ get: (tripKey: string) => map[tripKey] ?? NONE, send, confirm }), [map, send, confirm])
}

export function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setOpen(true))
    const hidden = Keyboard.addListener('keyboardDidHide', () => setOpen(false))
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [])
  return open
}

/** The phone's back button (or gesture) runs `onBack` while `active`, instead of leaving the app. */
export function useBack(active: boolean, onBack: () => void) {
  const latest = useRef(onBack)
  useEffect(() => {
    latest.current = onBack
  })
  useEffect(() => {
    if (!active) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current()
      return true
    })
    return () => subscription.remove()
  }, [active])
}
