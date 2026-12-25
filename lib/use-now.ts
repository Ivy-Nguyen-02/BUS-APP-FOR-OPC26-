'use client'

import { useEffect, useState } from 'react'

/** Current time in ms, refreshed on an interval. Null until mounted so server and client markup match. */
export function useNow(intervalMs: number) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
