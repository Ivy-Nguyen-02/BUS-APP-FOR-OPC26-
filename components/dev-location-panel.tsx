'use client'

import { MapPin, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BusMap } from '@/components/map'
import { Button } from '@/components/ui/button'
import { USER_LOCATION, type LatLng } from '@/lib/bus-data'
import { useDevLocation } from '@/lib/dev-location'
import type { Place } from '@/lib/plan-types'

const FIELD = 'h-9 w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

/** "10.7725, 106.698", as copied from a map. */
function parsePosition(text: string): LatLng | null {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text)
  if (!m) return null
  const [lat, lng] = [Number(m[1]), Number(m[2])]
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null
}

/** Puts the rider or the driver anywhere on the map, for testing. Rendered only under `pnpm dev`. */
export function DevLocationPanel() {
  const [position, setPosition] = useDevLocation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const typed = parsePosition(query)

  useEffect(() => {
    if (query.trim().length < 2 || parsePosition(query)) return setPlaces([])
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch(`/api/places?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : []))
        .then((list: Place[]) => setPlaces(list.slice(0, 5)))
        .catch(() => {})
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  function moveTo(next: LatLng) {
    setPosition(next)
    setQuery('')
  }

  if (!open) {
    return (
      <Button
        variant={position ? 'default' : 'outline'}
        size="sm"
        className="fixed left-2 top-1/2 z-[1200] shadow-md"
        aria-label="Chỉnh vị trí thử nghiệm"
        onClick={() => setOpen(true)}
      >
        <MapPin aria-hidden="true" />
        {position ? 'Vị trí thử' : 'GPS'}
      </Button>
    )
  }

  return (
    <section
      aria-label="Vị trí thử nghiệm"
      className="fixed inset-x-2 bottom-2 z-[1200] mx-auto flex max-w-md flex-col gap-3 rounded-2xl border bg-white p-4 shadow-xl sm:inset-x-auto sm:left-2"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Vị trí thử (chỉ có khi chạy local)</h2>
        <Button variant="ghost" size="icon" aria-label="Đóng" onClick={() => setOpen(false)}>
          <X aria-hidden="true" />
        </Button>
      </div>
      <form
        className="flex flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault()
          const next = typed ?? places[0]?.position
          if (next) moveTo(next)
        }}
      >
        <input className={FIELD} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tên trạm, hoặc 10.7725, 106.698" aria-label="Tên trạm hoặc tọa độ" />
        {places.map((place) => (
          <Button key={`${place.name}${place.position}`} type="button" variant="ghost" className="justify-start" onClick={() => moveTo(place.position)}>
            {place.name}
          </Button>
        ))}
      </form>
      <div className="h-64 overflow-hidden rounded-xl border">
        <BusMap center={position ?? USER_LOCATION} user={position ?? undefined} follow={position ?? undefined} onMapClick={setPosition} />
      </div>
      <p className="text-sm text-muted-foreground">
        {position ? `Đang đứng ở ${position.map((v) => v.toFixed(5)).join(', ')}.` : 'Đang dùng GPS thật.'} Chạm bản đồ để đổi chỗ.
      </p>
      <Button variant="outline" disabled={!position} onClick={() => setPosition(null)}>
        Dùng lại GPS thật
      </Button>
    </section>
  )
}
