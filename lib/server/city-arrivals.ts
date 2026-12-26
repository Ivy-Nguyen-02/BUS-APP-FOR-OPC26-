import 'server-only'

import cityIds from '@/data/bus/city-ids.json'
import type { CityBus, CityFeed } from '@/lib/live-arrivals'

/**
 * Buses on the road right now, from the arrival predictions behind the city's own
 * "Dự báo giờ" page (buyttphcm.com.vn). For each bus heading for a stop the city gives its
 * plate, distance and time to that stop; it does not give coordinates.
 * There is no published contract for this API, so every failure just means "no live data".
 */
const API = process.env.CITY_PREDICTION_API ?? 'https://apicms.ebms.vn/prediction'
const USER_AGENT = 'smartbus-live-arrivals/1.0'

/** The city's page refreshes every 15 s; all our users share one answer for as long. */
const CACHE_MS = 15_000
/** Old records stay in the feed for hours after a bus stops reporting. */
const MAX_AGE_MS = 3 * 60_000
const TIMEOUT_MS = 3_000
/** After a failure the city is left alone for this long, twice as long each time it fails again. */
const BACK_OFF_MS = 60_000
const MAX_BACK_OFF_MS = 10 * 60_000
/** Requests to the city per minute from this server, whatever our own traffic is. */
const MAX_PER_MINUTE = 60

const STOP_IDS: Record<string, string | undefined> = cityIds.stops
/** "<city route id>/<variant id>" to our line key, "<route>.<direction>". */
const LINE_KEYS: Record<string, string | undefined> = cityIds.variants

type CityCall = { r: number; v: number; arrs?: { d: number; t: number; dts: string; v: string }[] | null }

type State = { cache: Map<string, { at: number; feed: Promise<CityFeed | null> }>; sent: number[]; pausedUntil: number; failures: number }
const holder = globalThis as typeof globalThis & { __cityArrivals?: State }
const state = (holder.__cityArrivals ??= { cache: new Map(), sent: [], pausedUntil: 0, failures: 0 })

/** "50E61663" as painted on the bus: "50E-616.63". */
function plateLabel(plate: string) {
  const m = /^(\d{2}[A-Z]{1,2})(\d{3})(\d{2})$/.exec(plate)
  return m ? `${m[1]}-${m[2]}.${m[3]}` : plate
}

async function load(cityStop: string): Promise<CityFeed | null> {
  try {
    const res = await fetch(`${API}/predictbystopid/${cityStop}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const calls = (await res.json()) as CityCall[]
    if (!Array.isArray(calls)) throw new Error('unexpected answer')
    state.failures = 0
    const now = Date.now()
    const buses: CityBus[] = []
    for (const call of calls) {
      const lineKey = LINE_KEYS[`${call.r}/${call.v}`]
      if (!lineKey) continue
      for (const a of call.arrs ?? []) {
        const at = Date.parse(a.dts)
        const usable = /^\w{4,12}$/.test(a.v) && Number.isFinite(a.d) && Number.isFinite(a.t) && a.d >= 0 && a.t >= 0
        if (!usable || !(now - at < MAX_AGE_MS)) continue
        buses.push({ id: a.v, lineKey, plate: plateLabel(a.v), meters: a.d, seconds: a.t, at })
      }
    }
    return { now, buses }
  } catch (error) {
    // Stops asked for together fail together; that counts once.
    if (Date.now() >= state.pausedUntil) {
      state.pausedUntil = Date.now() + Math.min(MAX_BACK_OFF_MS, BACK_OFF_MS * 2 ** state.failures)
      state.failures++
    }
    console.warn(`[city] no live arrivals: ${(error as Error).message}`)
    return null
  }
}

/** Buses heading for one of our stops, or null when the city cannot be asked or does not answer. */
export async function getCityFeed(stopId: string): Promise<CityFeed | null> {
  const cityStop = STOP_IDS[stopId]
  if (!cityStop) return null
  const now = Date.now()
  const known = state.cache.get(cityStop)
  if (known && now - known.at < CACHE_MS) return known.feed
  state.sent = state.sent.filter((t) => now - t < 60_000)
  if (now < state.pausedUntil || state.sent.length >= MAX_PER_MINUTE) return null

  state.sent.push(now)
  for (const [key, entry] of state.cache) if (now - entry.at >= CACHE_MS) state.cache.delete(key)
  const feed = load(cityStop)
  state.cache.set(cityStop, { at: now, feed })
  return feed
}
