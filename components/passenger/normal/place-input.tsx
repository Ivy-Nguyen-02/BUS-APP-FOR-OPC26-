'use client'

import { useEffect, useId, useState } from 'react'
import { LocateFixed, MapPin } from 'lucide-react'
import { searchPlaces, type Place, type RouteNetwork } from '@/lib/hcmc-routes'
import { cn } from '@/lib/utils'
import { RouteBadge } from './route-badge'

export type PlaceValue = { kind: 'gps' } | { kind: 'place'; place: Place }

type Props = {
  network: RouteNetwork
  value: PlaceValue | null
  onChange: (value: PlaceValue | null) => void
  label: string
  placeholder: string
  allowGps?: boolean
  icon: 'origin' | 'destination'
}

export const placeLabel = (v: PlaceValue | null) => (v === null ? '' : v.kind === 'gps' ? 'Vị trí của bạn' : v.place.name)

/** Text box with stop-name suggestions from the real network (diacritics optional). */
export function PlaceInput({ network, value, onChange, label, placeholder, allowGps, icon }: Props) {
  const id = useId()
  const [text, setText] = useState(placeLabel(value))
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  // Follow outside changes (swap button, preset destination); typing clears value to null, which is ignored.
  useEffect(() => {
    if (value) setText(placeLabel(value))
  }, [value])

  const typed = text !== placeLabel(value)
  const results = typed ? searchPlaces(network, text, 6) : []
  // Matching stops first, so Enter picks what was typed; "your location" stays available last.
  const options: PlaceValue[] = [
    ...results.map((place) => ({ kind: 'place', place }) as const),
    ...(allowGps && (typed || value?.kind !== 'gps') ? [{ kind: 'gps' } as const] : []),
  ]

  function choose(v: PlaceValue) {
    onChange(v)
    setText(placeLabel(v))
    setOpen(false)
  }

  const Icon = icon === 'origin' ? LocateFixed : MapPin
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Icon
        className={cn(
          'pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2',
          icon === 'origin' ? 'text-sky-600' : 'text-passenger',
        )}
        aria-hidden="true"
      />
      <input
        id={id}
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        autoComplete="off"
        value={text}
        placeholder={placeholder}
        onFocus={(e) => {
          e.currentTarget.select()
          setOpen(true)
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setText(e.target.value)
          setActive(0)
          setOpen(true)
          if (value) onChange(null)
        }}
        onKeyDown={(e) => {
          if (!open || options.length === 0) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(options.length - 1, a + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(0, a - 1))
          } else if (e.key === 'Enter' && typed) {
            e.preventDefault()
            choose(options[active] ?? options[0])
          }
        }}
        className="h-11 w-full rounded-xl bg-muted pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-passenger/30"
      />
      {open && options.length > 0 && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute inset-x-0 top-full z-[1200] mt-1 max-h-72 overflow-y-auto rounded-xl border bg-white py-1 shadow-lg"
        >
          {options.map((opt, i) => (
            <li
              key={opt.kind === 'gps' ? 'gps' : opt.place.key}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault()
                choose(opt)
              }}
              onMouseEnter={() => setActive(i)}
              className={cn('flex cursor-pointer items-center gap-3 px-3 py-2', i === active && 'bg-muted')}
            >
              {opt.kind === 'gps' ? (
                <>
                  <LocateFixed className="size-4 shrink-0 text-sky-600" aria-hidden="true" />
                  <span className="font-medium">Vị trí của bạn</span>
                </>
              ) : (
                <>
                  <MapPin className="size-4 shrink-0 text-passenger" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{opt.place.name}</span>
                  <span className="flex shrink-0 gap-1">
                    {opt.place.routeRefs.map((r) => (
                      <RouteBadge key={r} number={r.padStart(2, '0')} className="h-5 min-w-7 rounded px-1 text-[11px]" />
                    ))}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {open && typed && text.trim() && results.length === 0 && (
        <p className="absolute inset-x-0 top-full z-[1200] mt-1 rounded-xl border bg-white px-3 py-2 text-sm text-muted-foreground shadow-lg">
          Không có trạm nào của tuyến 8, 50, 52 khớp với “{text}”.
        </p>
      )}
    </div>
  )
}
