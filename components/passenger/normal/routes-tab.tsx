'use client'

import { useState } from 'react'
import { Building2, Clock, MapPin, Route as RouteIcon, Search, Star, Ticket, Timer, Umbrella } from 'lucide-react'
import { formatHeadway, formatHours, type NetRoute, type RouteNetwork } from '@/lib/hcmc-routes'
import { useFavoriteRoutes } from '@/lib/persistent-store'
import { cn, normalizeSearch } from '@/lib/utils'
import { RouteBadge } from './route-badge'

export type RouteSelection = { ref: string; direction: number }

type Props = {
  network: RouteNetwork
  selected: RouteSelection | null
  onSelect: (selection: RouteSelection | null) => void
  onlyFavorites?: boolean
}

function matches(route: NetRoute, q: string) {
  if (!q) return true
  const num = q.replace(/^0+(?=\d)/, '')
  if (/^\d+$/.test(num)) return route.ref.startsWith(num)
  const haystack = normalizeSearch(
    `${route.operator} ${route.directions.map((d) => `${d.from} ${d.to} ${d.stops.map((s) => s.name).join(' ')}`).join(' ')}`,
  )
  return q.split(/\s+/).every((w) => haystack.includes(w))
}

export function RoutesTab({ network, selected, onSelect, onlyFavorites }: Props) {
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useFavoriteRoutes()
  const q = normalizeSearch(query)

  const routes = network.routes.filter((r) => (!onlyFavorites || favorites.includes(r.display)) && matches(r, q))

  function toggleFavorite(route: NetRoute) {
    setFavorites(favorites.includes(route.display) ? favorites.filter((n) => n !== route.display) : [...favorites, route.display])
  }

  return (
    <div className="flex flex-col gap-4">
      {!onlyFavorites && (
        <div className="flex items-center gap-2 rounded-2xl border bg-white px-4 shadow-sm focus-within:border-passenger focus-within:ring-2 focus-within:ring-passenger/20">
          <Search className="size-5 text-muted-foreground" aria-hidden="true" />
          <label htmlFor="route-search" className="sr-only">
            Tìm tuyến xe
          </label>
          <input
            id="route-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm số tuyến, tên trạm hoặc địa điểm"
            className="h-12 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
          />
        </div>
      )}

      {routes.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {onlyFavorites
            ? 'Bạn chưa có tuyến yêu thích. Nhấn biểu tượng ngôi sao ở mục Tuyến xe để lưu.'
            : 'Không tìm thấy tuyến phù hợp.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {routes.map((route) => {
            const isFavorite = favorites.includes(route.display)
            const isSelected = selected?.ref === route.ref
            const first = route.directions[0]
            return (
              <li
                key={route.ref}
                className={cn(
                  'rounded-2xl border bg-white shadow-sm transition-colors',
                  isSelected && 'border-passenger ring-2 ring-passenger/20',
                )}
              >
                <div className="flex items-stretch gap-2">
                  <button
                    type="button"
                    onClick={() => onSelect(isSelected ? null : { ref: route.ref, direction: 0 })}
                    aria-expanded={isSelected}
                    className="flex flex-1 items-start gap-3 p-4 text-left"
                  >
                    <RouteBadge number={route.display} className="h-9 min-w-12 text-base" />
                    <span className="flex flex-col gap-1.5">
                      <span className="font-semibold leading-snug">
                        {first.from} – {first.to}
                      </span>
                      <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3.5" aria-hidden="true" />
                          {formatHours(route.hours)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Timer className="size-3.5" aria-hidden="true" />
                          {formatHeadway(route.headway)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Ticket className="size-3.5" aria-hidden="true" />
                          {route.fare}
                        </span>
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(route)}
                    aria-pressed={isFavorite}
                    aria-label={isFavorite ? `Bỏ yêu thích tuyến ${route.display}` : `Yêu thích tuyến ${route.display}`}
                    className="flex w-12 items-center justify-center rounded-r-2xl hover:bg-muted"
                  >
                    <Star
                      className={cn('size-5', isFavorite ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground')}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {isSelected && selected && <RouteDetail route={route} direction={selected.direction} onDirection={(d) => onSelect({ ref: route.ref, direction: d })} />}
              </li>
            )
          })}
        </ul>
      )}

      <p className="text-center text-xs text-muted-foreground">{network.attribution}</p>
    </div>
  )
}

function RouteDetail({ route, direction, onDirection }: { route: NetRoute; direction: number; onDirection: (d: number) => void }) {
  const dir = route.directions[direction] ?? route.directions[0]
  return (
    <div className="border-t px-4 pb-4 pt-3">
      <div role="tablist" aria-label="Chiều chạy" className="grid grid-cols-2 gap-2">
        {route.directions.map((d, i) => (
          <button
            key={d.key}
            type="button"
            role="tab"
            aria-selected={i === direction}
            onClick={() => onDirection(i)}
            className={cn(
              'rounded-xl border-2 px-3 py-2 text-left text-xs font-semibold leading-snug',
              i === direction ? 'border-passenger bg-passenger-soft text-passenger' : 'text-muted-foreground hover:bg-muted',
            )}
          >
            Đi {d.to}
          </button>
        ))}
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <RouteIcon className="size-3.5" aria-hidden="true" />
          <dt className="sr-only">Chiều dài</dt>
          <dd>
            {dir.lengthKm.toLocaleString('vi-VN')} km · {dir.stops.length} trạm
          </dd>
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Building2 className="size-3.5 shrink-0" aria-hidden="true" />
          <dt className="sr-only">Đơn vị vận hành</dt>
          <dd className="truncate">{route.operator}</dd>
        </div>
      </dl>

      <ol className="mt-3 max-h-80 overflow-y-auto rounded-xl bg-muted/50 py-1">
        {dir.stops.map((stop, i) => {
          const terminal = i === 0 || i === dir.stops.length - 1
          return (
            <li key={`${stop.osmId}-${i}`} className="flex items-center gap-3 px-3 py-1.5 text-sm">
              <span className="flex w-5 shrink-0 justify-center" aria-hidden="true">
                {terminal ? (
                  <MapPin className="size-4 text-passenger" />
                ) : (
                  <span className="size-2 rounded-full border-2 border-passenger bg-white" />
                )}
              </span>
              <span className={cn('min-w-0 flex-1 truncate', terminal && 'font-semibold')}>{stop.name}</span>
              {stop.amenities?.includes('shelter') && (
                <Umbrella className="size-3.5 shrink-0 text-muted-foreground" aria-label="Có mái che" />
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
