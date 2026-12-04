'use client'

import type { BusRoute } from '@/lib/bus-data'
import { useAccessibilityMode } from '@/lib/persistent-store'
import { AccessiblePassenger } from './accessible/accessible-passenger'
import { NormalPassenger } from './normal/normal-passenger'

export function PassengerApp({ routes }: { routes: BusRoute[] }) {
  const [a11y] = useAccessibilityMode()
  return a11y ? <AccessiblePassenger /> : <NormalPassenger routes={routes} />
}
