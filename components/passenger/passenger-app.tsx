'use client'

import type { BusRoute } from '@/lib/bus-data'
import { useAccessibilityMode } from '@/lib/persistent-store'
import { AccessiblePassenger } from './accessible/accessible-passenger'
import { NormalPassenger, type PassengerStart } from './normal/normal-passenger'

export function PassengerApp({ routes, start }: { routes: BusRoute[]; start?: PassengerStart }) {
  const [a11y] = useAccessibilityMode()
  return a11y ? <AccessiblePassenger /> : <NormalPassenger routes={routes} start={start} />
}
