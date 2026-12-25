'use client'

import { useEffect, useState } from 'react'
import { loadRouteNetwork, type RouteNetwork } from './hcmc-routes'

/** The real 8/50/52 network, loaded once per page and shared by every caller. */
export function useRouteNetwork() {
  const [network, setNetwork] = useState<RouteNetwork | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let alive = true
    loadRouteNetwork().then(
      (n) => alive && setNetwork(n),
      () => alive && setError(true),
    )
    return () => {
      alive = false
    }
  }, [])
  return { network, error }
}
