import { useEffect, useRef, useState } from 'react'
import type { LatLng } from './bus-data'
import { distanceMeters } from './route-geometry'
import { MAX_WALK_M, type WalkRoute } from './walk'
import { alongWay } from './walk-steps'

type Request = (from: LatLng, to: LatLng) => Promise<Response>

const KEPT = 40
const REPLAN_MS = 20_000
const OFF_WAY_M = 30

/** Ways already asked for: opening the same trip again costs nothing of the free plan. */
const asked = new Map<string, Promise<WalkRoute>>()

function wayBetween(from: LatLng, to: LatLng, request: Request) {
  const key = [...from, ...to].map((v) => v.toFixed(5)).join()
  let way = asked.get(key)
  if (!way) {
    way = request(from, to).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status))
      const route = (await res.json()) as WalkRoute
      if (route.points.length < 2) throw new Error('no way')
      return route
    })
    asked.set(key, way)
    way.catch(() => asked.delete(key))
    if (asked.size > KEPT) asked.delete(asked.keys().next().value!)
  }
  return way
}

const NONE: (WalkRoute | null)[] = []

/** The ways of several walks, null where there is none or it is not known. `walks` must be memoised. */
export function useWalkWays(walks: ([LatLng, LatLng] | null)[] | null, request: Request) {
  const [found, setFound] = useState<{ walks: typeof walks; ways: (WalkRoute | null)[] }>({ walks: null, ways: NONE })
  useEffect(() => {
    if (!walks) return
    let over = false
    void (async () => {
      const ways: (WalkRoute | null)[] = walks.map(() => null)
      // One after the other: only a few questions a second are allowed.
      for (const [i, walk] of walks.entries()) {
        if (!walk || distanceMeters(...walk) > MAX_WALK_M) continue
        ways[i] = await wayBetween(...walk, request).catch(() => null)
        if (over) return
        setFound({ walks, ways: [...ways] })
      }
    })()
    return () => {
      over = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walks])
  return found.walks === walks ? found.ways : NONE
}

export type WalkTo = {
  status: 'no-position' | 'too-far' | 'loading' | 'failed' | 'ready'
  route: WalkRoute | null
  /** Metres walked along it. */
  along: number
  retry: () => void
}

/** The way from the rider to a stop, asked for again when they leave it. Null while `to` is null. `to` must be stable. */
export function useWalkTo(to: LatLng | null, at: LatLng | null, accuracy: number, request: Request): WalkTo | null {
  const [plan, setPlan] = useState<{ to: LatLng; from: LatLng; n: number } | null>(null)
  const [answer, setAnswer] = useState<{ to: LatLng; route: WalkRoute | null } | null>(null)
  const [along, setAlong] = useState(0)
  const plannedAt = useRef(0)
  const route = to && answer?.to === to ? answer.route : null
  const tooFar = to !== null && at !== null && distanceMeters(at, to) > MAX_WALK_M

  useEffect(() => {
    if (!to) return setPlan(null)
    if (!at || tooFar) return
    const current = plan?.to === to
    if (current && !route) return
    if (current && route) {
      const walked = alongWay(route, at, OFF_WAY_M + accuracy)
      if (walked !== null) return setAlong(walked)
      if (Date.now() - plannedAt.current < REPLAN_MS) return
    }
    plannedAt.current = Date.now()
    setPlan({ to, from: at, n: 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to, at, tooFar, route])

  useEffect(() => {
    if (!plan) return
    let over = false
    wayBetween(plan.from, plan.to, request).then(
      (next) => {
        if (over) return
        setAlong(0)
        setAnswer({ to: plan.to, route: next })
      },
      // A way that is already shown stays.
      () => !over && setAnswer((old) => (old?.to === plan.to && old.route ? old : { to: plan.to, route: null })),
    )
    return () => {
      over = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan])

  if (!to) return null
  const failed = answer?.to === to && answer.route === null
  return {
    status: route ? 'ready' : !at ? 'no-position' : tooFar ? 'too-far' : failed ? 'failed' : 'loading',
    route,
    along,
    retry: () => {
      if (!at) return
      setAnswer(null)
      setPlan((old) => ({ to, from: at, n: (old?.n ?? 0) + 1 }))
    },
  }
}

/** Why no way is shown, for the rider. */
export const WALK_STATUS: Record<Exclude<WalkTo['status'], 'ready'>, string> = {
  'no-position': 'Bạn bật định vị để được chỉ đường đi bộ tới trạm này nhé.',
  'too-far': 'Trạm này cách bạn hơn 3 km. Bạn dùng mục Tìm đường để đi xe buýt tới nhé.',
  loading: 'Đang tìm đường đi bộ…',
  failed: 'Chưa lấy được đường đi bộ.',
}
