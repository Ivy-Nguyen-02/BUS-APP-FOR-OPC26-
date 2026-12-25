'use client'

import { useEffect, useState } from 'react'
import type { StationWaiting, WaitingMessage } from './live-types'

const POLL_MS = 3000
/** While polling, how often the live channel is tried again. */
const RECONNECT_MS = 15_000

/** Stops where visually impaired riders wait: live over /ws, or polled while that cannot be reached. */
export function useWaitingStations(initial: StationWaiting[]) {
  const [stations, setStations] = useState(initial)
  const [live, setLive] = useState(false)

  useEffect(() => {
    let closed = false
    let socket: WebSocket | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let triedAt = 0

    function connect(port: number, ticket: string) {
      triedAt = Date.now()
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
      try {
        socket = new WebSocket(`${scheme}://${location.hostname}:${port}/ws?ticket=${encodeURIComponent(ticket)}`)
      } catch {
        socket = undefined
        return
      }
      const mine = socket
      mine.onopen = () => !closed && setLive(true)
      mine.onmessage = (event) => {
        if (closed) return
        const message = JSON.parse(event.data as string) as WaitingMessage
        if (message.type === 'stations') return setStations(message.stations)
        const { station } = message
        setStations((all) => {
          const others = all.filter((s) => s.station_id !== station.station_id)
          return station.waiting > 0 ? [...others, station] : others
        })
      }
      mine.onclose = () => {
        if (closed) return
        socket = undefined
        setLive(false)
      }
    }

    async function poll() {
      if (socket?.readyState !== WebSocket.OPEN && document.visibilityState === 'visible') {
        try {
          const res = await fetch('/api/admin/waiting', { cache: 'no-store' })
          if (res.ok && !closed) {
            const data = (await res.json()) as { stations: StationWaiting[]; socket: { port: number; ticket: string } | null }
            setStations(data.stations)
            if (data.socket && !socket && Date.now() - triedAt > RECONNECT_MS) connect(data.socket.port, data.socket.ticket)
          }
        } catch {
          // Offline: keep the last known list.
        }
      }
      if (!closed) timer = setTimeout(poll, POLL_MS)
    }

    void poll()
    return () => {
      closed = true
      clearTimeout(timer)
      socket?.close()
    }
  }, [])

  return { stations: [...stations].sort((a, b) => b.waiting - a.waiting || a.name.localeCompare(b.name, 'vi')), live }
}
