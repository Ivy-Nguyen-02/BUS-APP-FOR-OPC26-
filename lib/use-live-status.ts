'use client'

import { useEffect, useState } from 'react'
import type { LiveSnapshot } from '@/lib/live-types'

const POLL_MS = 3000

/**
 * Polls a live-status endpoint (/api/live, or /api/driver/live for drivers).
 * Returns null until the first answer, and keeps the last good snapshot if a poll fails.
 * Polling pauses while the tab is hidden.
 */
export function useLiveStatus(url = '/api/live') {
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null)

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let controller: AbortController | undefined
    let inFlight = false

    async function poll() {
      inFlight = true
      if (document.visibilityState === 'visible') {
        controller = new AbortController()
        try {
          const res = await fetch(url, { cache: 'no-store', signal: controller.signal })
          if (res.ok && !cancelled) setSnapshot((await res.json()) as LiveSnapshot)
        } catch {
          // Offline or aborted: keep showing the last snapshot.
        }
      }
      inFlight = false
      if (!cancelled) timer = setTimeout(poll, POLL_MS)
    }

    function onVisible() {
      // Refresh right away when the tab comes back, unless a poll is already running.
      if (document.visibilityState !== 'visible' || inFlight) return
      clearTimeout(timer)
      poll()
    }

    poll()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      clearTimeout(timer)
      controller?.abort()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [url])

  return snapshot
}
