'use client'

import { useEffect, useState } from 'react'
import { MapPin } from 'lucide-react'
import { placeLine } from '@/lib/plan-format'
import type { Place } from '@/lib/plan-types'
import { cn } from '@/lib/utils'

/** Places, addresses and stops matching what is typed, while `wanted`; those close to `near` ("lat,lng") come first. */
export function usePlaceSuggestions(text: string, near: string, wanted: boolean): Place[] {
  const [suggestions, setSuggestions] = useState<Place[]>([])
  const asks = wanted && text.length >= 2
  useEffect(() => {
    if (!asks) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch(`/api/places?q=${encodeURIComponent(text)}&near=${near}`, { signal: controller.signal })
        .then((res) => (res.ok ? (res.json() as Promise<Place[]>) : []))
        .then(setSuggestions)
        .catch(() => {})
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [asks, text, near])
  return asks ? suggestions : []
}

/** The suggestions under a text field; the field's wrapper must be `relative`. */
export function PlaceList({ label, places, onPick, className }: { label: string; places: Place[]; onPick: (place: Place) => void; className?: string }) {
  if (places.length === 0) return null
  return (
    <ul aria-label={label} className={cn('absolute inset-x-0 top-12 z-20 max-h-72 overflow-y-auto rounded-xl border bg-white py-1 shadow-lg', className)}>
      {places.map((place) => (
        <li key={`${place.name}.${place.kind}.${place.position.join(',')}`}>
          <button
            type="button"
            // Keeps the text field focused, so that the list is still there when the tap ends.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(place)}
            className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-muted"
          >
            <MapPin className="size-4 shrink-0 text-passenger" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{place.name}</span>
              <span className="line-clamp-2 text-xs text-muted-foreground">{placeLine(place)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
