import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, BackHandler, Keyboard } from 'react-native'
import { prepareLine, type PreparedLine, type StationData } from '@/lib/live-arrivals'
import type { BoardingEntry, BoardingMap, LiveSnapshot } from '@/lib/live-types'
import type { NearStop } from '@/lib/plan-types'
import { api } from './api'
import { useRiderLocation } from './location'

const POLL_MS = 3000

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
  const retry = useCallback(() => {
    setState({ path: null, data: null, failed: false })
    setAttempt((n) => n + 1)
  }, [])
  const ready = state.path === path
  return { data: ready ? state.data : null, failed: ready && state.failed, retry }
}

/** The stops closest to the rider where a bus can be boarded. */
export function useNearStops() {
  const { position, locating } = useRiderLocation()
  return useApi<NearStop[]>(locating ? null : `/api/stops?near=${position.join(',')}&limit=3`)
}

export type LoadedStation = { station: StationData; lines: PreparedLine[] }

/** Stops with the routes calling there. `ids` must be a stable array. Stops still loading are absent. */
export function useStations(ids: readonly string[]) {
  const [data, setData] = useState<Record<string, LoadedStation>>({})
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    for (const id of ids) {
      api(`/api/stops/${encodeURIComponent(id)}`, { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(String(res.status))
          const station = (await res.json()) as StationData
          const loaded = { station, lines: station.lines.map(prepareLine) }
          if (!controller.signal.aborted) setData((previous) => ({ ...previous, [id]: loaded }))
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true)
        })
    }
    return () => controller.abort()
  }, [ids, attempt])
  return { stations: data, failed, retry: useCallback(() => setAttempt((n) => n + 1), []) }
}

/** Runs `poll` now, every 3 seconds, and when the app comes back to the front; not while it is in the background. */
function usePolling(poll: () => Promise<void>) {
  useEffect(() => {
    const run = () => {
      if (AppState.currentState !== 'background') void poll()
    }
    run()
    const id = setInterval(run, POLL_MS)
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && run())
    return () => {
      clearInterval(id)
      subscription.remove()
    }
  }, [poll])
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
