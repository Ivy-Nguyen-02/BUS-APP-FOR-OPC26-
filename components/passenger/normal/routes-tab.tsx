'use client'

import { useState } from 'react'
import { Clock, MapPin, Search, Star, Ticket, Timer } from 'lucide-react'
import type { BusRoute, LatLng } from '@/lib/bus-data'
import { useFavoriteRoutes } from '@/lib/persistent-store'
import { cn, normalizeSearch } from '@/lib/utils'
import { RouteBadge } from './route-badge'

export type RouteDetail = BusRoute & {
  directions: { direction: number; headsign: string; shape: LatLng[] | null; stops: { id: string; name: string; lat: number; lng: number }[] }[]
}

type Props = {
  routes: BusRoute[]
  selectedRoute: string | null
  onSelectRoute: (route: string) => void
  /** Stops of the selected route once loaded, and which direction is shown (index in `directions`). */
  detail: RouteDetail | null
  /** The selected route could not be loaded. */
  failed: boolean
  onRetry: () => void
  direction: number
  onDirection: (direction: number) => void
  onOpenStop: (stationId: string) => void
  onlyFavorites?: boolean
}

export function RoutesTab({ routes: allRoutes, selectedRoute, onSelectRoute, detail, failed, onRetry, direction, onDirection, onOpenStop, onlyFavorites }: Props) {
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useFavoriteRoutes()

  const normalized = normalizeSearch(query)
  const routes = allRoutes.filter((route) => {
    if (onlyFavorites && !favorites.includes(route.number)) return false
    if (!normalized) return true
    return route.number.includes(normalized) || normalizeSearch(route.name).includes(normalized)
  })

  function toggleFavorite(route: BusRoute) {
    setFavorites(
      favorites.includes(route.number)
        ? favorites.filter((n) => n !== route.number)
        : [...favorites, route.number],
    )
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
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm số tuyến hoặc tên tuyến"
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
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
          {/* The chosen route first: next to the map that shows it. */}
          {[...routes].sort((a, b) => Number(b.number === selectedRoute) - Number(a.number === selectedRoute)).map((route) => {
            const isFavorite = favorites.includes(route.number)
            const isSelected = selectedRoute === route.number
            return (
              <li
                key={route.number}
                className={cn(
                  'rounded-2xl border bg-white shadow-sm transition-colors',
                  isSelected && 'border-passenger ring-2 ring-passenger/20',
                )}
              >
                <div className="flex items-stretch gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectRoute(route.number)}
                    aria-pressed={isSelected}
                    className="flex flex-1 items-start gap-3 p-4 text-left"
                  >
                    <RouteBadge number={route.number} className="h-9 min-w-12 text-base" />
                    <span className="flex flex-col gap-1.5">
                      <span className="font-semibold leading-snug">{route.name}</span>
                      <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3.5" aria-hidden="true" />
                          {route.hours}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Timer className="size-3.5" aria-hidden="true" />
                          {route.frequency}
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
                    aria-label={isFavorite ? `Bỏ yêu thích tuyến ${route.number}` : `Yêu thích tuyến ${route.number}`}
                    className="flex w-12 items-center justify-center rounded-r-2xl hover:bg-muted"
                  >
                    <Star
                      className={cn('size-5', isFavorite ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground')}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                {isSelected && !detail && (
                  <div role="status" className="border-t px-4 py-3 text-sm text-muted-foreground">
                    {failed ? 'Chưa tải được lộ trình của tuyến này.' : 'Đang tải lộ trình…'}
                    {failed && (
                      <button type="button" onClick={onRetry} className="ml-2 min-h-11 rounded-xl border px-4 font-semibold text-foreground hover:bg-muted">
                        Thử lại
                      </button>
                    )}
                  </div>
                )}
                {isSelected && detail && detail.directions.length > 0 && (
                  <DirectionStops detail={detail} direction={direction} onDirection={onDirection} onOpenStop={onOpenStop} />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function DirectionStops({ detail, direction, onDirection, onOpenStop }: Pick<Props, 'direction' | 'onDirection' | 'onOpenStop'> & { detail: RouteDetail }) {
  const shown = detail.directions[direction] ?? detail.directions[0]
  return (
    <div className="border-t px-4 pb-4 pt-3">
      <div role="group" aria-label="Chiều chạy" className="grid grid-cols-2 gap-2">
        {detail.directions.map((d, i) => (
          <button
            key={d.direction}
            type="button"
            aria-pressed={d === shown}
            onClick={() => onDirection(i)}
            className={cn(
              'min-h-11 rounded-xl border-2 px-3 py-2 text-left text-xs font-semibold leading-snug',
              d !== shown ? 'text-muted-foreground hover:bg-muted' : d.direction === 1 ? 'border-passenger bg-passenger-soft text-passenger' : 'border-driver bg-driver-soft text-driver',
            )}
          >
            {/* The colour of this direction's line on the map. */}
            <span className={cn('mb-1 flex items-center gap-1.5', d.direction === 1 ? 'text-passenger' : 'text-driver')}>
              <span className={cn('h-1.5 w-5 rounded-full', d.direction === 1 ? 'bg-passenger' : 'bg-driver')} aria-hidden="true" />
              {d.direction === 1 ? 'Lượt về' : 'Lượt đi'}
            </span>
            Đi {d.headsign}
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{shown.stops.length} trạm</p>
      <ol className="mt-2 max-h-80 overflow-y-auto rounded-xl bg-muted/50 py-1">
        {shown.stops.map((stop, i) => {
          const terminal = i === 0 || i === shown.stops.length - 1
          return (
            <li key={`${stop.id}-${i}`}>
              <button type="button" onClick={() => onOpenStop(stop.id)} className="flex min-h-11 w-full items-center gap-3 px-3 py-1.5 text-left text-sm hover:bg-muted">
              <span className="flex w-5 shrink-0 justify-center" aria-hidden="true">
                {terminal ? <MapPin className={cn('size-4', shown.direction === 1 ? 'text-passenger' : 'text-driver')} /> : <span className={cn('size-2 rounded-full border-2 bg-white', shown.direction === 1 ? 'border-passenger' : 'border-driver')} />}
              </span>
              <span className={cn('min-w-0 flex-1 truncate', terminal && 'font-semibold')}>{stop.name}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
