'use client'

import { useEffect, useState } from 'react'
import type { BusRoute } from '@/lib/bus-data'
import { rememberAccessibilityMode, useAccessibilityMode } from '@/lib/persistent-store'
import { AccessiblePassenger } from './accessible/accessible-passenger'
import { NormalPassenger, type PassengerStart } from './normal/normal-passenger'

type Props = {
  routes: BusRoute[]
  start?: PassengerStart
  name: string | null
  /** The accessibility mode as the server knows it from the cookie. */
  a11yAtStart: boolean
  /** Whether the map can show the traffic. */
  hasTraffic: boolean
}

export function PassengerApp({ routes, start, name, a11yAtStart, hasTraffic }: Props) {
  const [stored] = useAccessibilityMode()
  // The first drawing must be the one the server sent; from then on the device decides.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  useEffect(() => {
    if (ready) rememberAccessibilityMode(stored)
  }, [ready, stored])
  const a11y = ready ? stored : a11yAtStart
  return a11y ? <AccessiblePassenger /> : <NormalPassenger routes={routes} start={start} name={name} hasTraffic={hasTraffic} />
}
