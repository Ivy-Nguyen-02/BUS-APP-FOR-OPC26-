'use client'

import { useCallback, useEffect, useRef } from 'react'

const FRESH_MS = 2000

/** Where the top of the phone points, in degrees from north. Null without a compass, and on an iPhone, which gives it only to pages that asked. */
export function useCompass(active: boolean) {
  const last = useRef<{ heading: number; at: number } | null>(null)
  useEffect(() => {
    if (!active) return
    function read(event: DeviceOrientationEvent & { webkitCompassHeading?: number }) {
      const { alpha, beta, gamma, absolute, webkitCompassHeading } = event
      if (typeof webkitCompassHeading === 'number') last.current = { heading: webkitCompassHeading, at: Date.now() }
      // Held upright or on its side, the angles no longer say where the rider faces.
      else if (absolute && alpha !== null && Math.abs(beta ?? 90) < 70 && Math.abs(gamma ?? 90) < 45) last.current = { heading: (360 - alpha) % 360, at: Date.now() }
    }
    const events = ['deviceorientationabsolute', 'deviceorientation'] as const
    for (const name of events) window.addEventListener(name as 'deviceorientation', read)
    return () => {
      for (const name of events) window.removeEventListener(name as 'deviceorientation', read)
    }
  }, [active])
  return useCallback(() => (last.current && Date.now() - last.current.at < FRESH_MS ? last.current.heading : null), [])
}
