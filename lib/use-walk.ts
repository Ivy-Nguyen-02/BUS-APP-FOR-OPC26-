import { useEffect, useRef, useState } from 'react'
import type { LatLng } from './bus-data'
import { Walk, type WalkAdvice, type WalkFix } from './walk'

type Options = {
  /** Where to walk now; undefined when the rider is not on the way to a stop. `key` changes with every new walk. */
  stop: { key: string; name: string; position: LatLng; quietIfThere: boolean } | undefined
  fix: WalkFix | null
  /** Where the phone points, in degrees from north. */
  compass: () => number | null
  request: (from: LatLng, to: LatLng) => Promise<Response>
  /** Changes every few seconds, so that advice held back while the voice was busy is said once it is free. */
  tick: number
  /** Says the advice; false when it has to wait. */
  say: (advice: WalkAdvice) => boolean
}

/** Follows the rider on foot to a stop, on the web and in the Android app. */
export function useWalk({ stop, fix, compass, request, tick, say }: Options) {
  const current = useRef<{ key: string; walk: Walk } | null>(null)
  /** Metres to go; null when not walking, or when the position is not good enough to tell. */
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (!stop || !fix) return setLeft(null)
    if (current.current?.key !== stop.key) current.current = { key: stop.key, walk: new Walk(request, stop.position, stop.name, stop.quietIfThere) }
    const { walk } = current.current
    const advice = walk.update(fix, compass(), Date.now())
    setLeft(walk.left)
    if (advice && say(advice)) walk.done(advice.key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop?.key, fix, tick])
  return { left, now: () => (stop && current.current?.key === stop.key ? current.current.walk.now() : null) }
}
