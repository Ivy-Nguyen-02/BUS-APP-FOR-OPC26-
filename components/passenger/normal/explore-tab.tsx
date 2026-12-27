'use client'

import { useState } from 'react'
import { Briefcase, ChevronRight, GraduationCap, House, LocateOff, MapPin, Search, Users } from 'lucide-react'
import type { NearbyStop } from '@/lib/bus-data'
import { CROWD_LABEL } from '@/lib/crowd'
import { etaLabel, stationArrivals } from '@/lib/live-arrivals'
import type { LiveSnapshot } from '@/lib/live-types'
import type { Place } from '@/lib/plan-types'
import type { LoadedStation } from '@/lib/use-stations'
import { cn } from '@/lib/utils'
import { PlaceList, usePlaceSuggestions } from './place-suggestions'
import { RouteBadge } from './route-badge'

const QUICK_PLACES = [
  { label: 'Nhà', icon: House, destination: 'Bến xe buýt Quận 8' },
  { label: 'Trường học', icon: GraduationCap, destination: 'Bến xe buýt Khu A - Đại học Quốc gia' },
  { label: 'Công ty', icon: Briefcase, destination: 'Ngã ba Hàng Xanh' },
]

const CROWD_STYLE: Record<string, string> = {
  Vắng: 'bg-passenger-soft text-passenger',
  Vừa: 'bg-amber-50 text-amber-700',
  Đông: 'bg-red-50 text-red-700',
  'Quá tải': 'bg-red-600 text-white',
}

/** Crowd on a route from its onboard cameras: the emptiest bus currently reporting, if any. */
function liveRouteCrowd(live: LiveSnapshot | null, route: string) {
  const order = ['low', 'medium', 'high', 'overload'] as const
  const levels = Object.values(live?.vehicles ?? {})
    .filter((v) => v.routeNumber === route)
    .map((v) => v.level)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
  return levels.length > 0 ? CROWD_LABEL[levels[0]] : null
}

type Props = {
  /** Stops that could not be loaded; they are being tried again. */
  failed: readonly string[]
  live: LiveSnapshot | null
  /** Stops around the rider, nearest first. */
  nearby: NearbyStop[]
  /** Why the list is not around the rider's own position, if it is not. */
  note: string | null
  /** Current time for the arrival countdown; null before the page has mounted. */
  now: number | null
  /** Nearby stops with the routes calling there, once loaded from the database. */
  stations: Record<string, LoadedStation>
  onTrack: (stationId: string, lineKey: string) => void
  onOpenStop: (stationId: string) => void
}

const MAX_ARRIVALS = 4

export function ExploreTab({ failed, live, nearby, note, now, stations, onTrack, onOpenStop }: Props) {
  const anyLive = nearby.some((s) => live?.stops[s.id])
  return (
      <section aria-labelledby="nearby-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="nearby-heading" className="text-lg font-bold">
            Trạm gần bạn
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-passenger">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-passenger opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-passenger" />
            </span>
            {anyLive ? 'Camera AI · trực tiếp' : 'Số người chờ mô phỏng'}
          </span>
        </div>
        {note && (
          <p className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
            <LocateOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {note}
          </p>
        )}
        <p className="mb-3 text-sm text-muted-foreground">Chạm vào trạm để xem mọi tuyến và xe sắp đến, hoặc chạm vào một xe để theo dõi.</p>
        <ul className="flex flex-col gap-3">
          {nearby.map((stop) => {
            const waiting = live?.stops[stop.id]?.waiting ?? stop.waiting
            const loaded = stations[stop.id]
            const arrivals = loaded && now !== null ? stationArrivals(loaded.lines, stop.id, now).slice(0, MAX_ARRIVALS) : null
            return (
            <li key={stop.id} className="rounded-2xl border bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <button type="button" onClick={() => onOpenStop(stop.id)} aria-label={`Xem trạm ${stop.name}`} className="flex items-start gap-3 text-left hover:text-passenger">
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-passenger-soft text-passenger">
                    <MapPin className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="font-semibold">{stop.name}</h3>
                    <p className="text-sm text-muted-foreground">
                      {[stop.street, stop.distance].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </button>
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
                  title="Số người đang chờ (Camera AI)"
                >
                  <Users className="size-3.5" aria-hidden="true" />
                  {waiting} đang chờ
                </span>
              </div>
              {arrivals === null ? (
                <p className="mt-3 rounded-xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">{failed.includes(stop.id) ? 'Chưa tải được xe sắp đến. Đang thử lại…' : 'Đang tải xe sắp đến…'}</p>
              ) : arrivals.length === 0 ? (
                <p className="mt-3 rounded-xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">Chưa có tuyến nào đón khách tại trạm này.</p>
              ) : (
                <ul className="mt-3 flex flex-col divide-y rounded-xl bg-muted/60">
                  {arrivals.map((arrival) => {
                    const crowd = liveRouteCrowd(live, arrival.route)
                    const soon = arrival.status !== 'scheduled'
                    return (
                      <li key={arrival.lineKey}>
                        <button
                          type="button"
                          onClick={() => onTrack(stop.id, arrival.lineKey)}
                          aria-label={`Theo dõi xe ${arrival.route} đi ${arrival.headsign} tại trạm ${stop.name}`}
                          className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted"
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <RouteBadge number={arrival.route} />
                            <span className="min-w-0 truncate text-sm text-muted-foreground">Đi {arrival.headsign}</span>
                            {crowd && (
                              <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', CROWD_STYLE[crowd])}>{crowd}</span>
                            )}
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <span className={cn('text-lg font-bold tabular-nums', soon ? 'text-amber-600' : 'text-passenger')}>
                              {etaLabel(arrival)}
                            </span>
                            <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
              {loaded && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {loaded.real ? 'Giờ đến thật, theo hệ thống xe buýt thành phố.' : 'Giờ đến mô phỏng: chưa có dữ liệu xe thật tại trạm này.'}
                </p>
              )}
            </li>
            )
          })}
        </ul>
      </section>
  )
}

/** "Bạn muốn đi đâu?" and the usual places, laid over the map. */
export function MapSearch({ near, onPlan }: { /** Suggestions close to this point ("lat,lng") come first. */ near: string; onPlan: (destination: string, place?: Place) => void }) {
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)
  const suggestions = usePlaceSuggestions(text.trim(), near, focused)
  return (
    <div className="flex flex-col gap-2">
      {/* The address and the links do the same as the handlers, for a tap before the page's code has arrived. */}
      <form
        action="/hanh-khach"
        onSubmit={(e) => {
          e.preventDefault()
          const value = new FormData(e.currentTarget).get('den')?.toString() ?? ''
          onPlan(value)
        }}
        className="relative flex items-center gap-2 rounded-2xl border bg-white p-1.5 pl-4 shadow-md focus-within:border-passenger focus-within:ring-2 focus-within:ring-passenger/20"
      >
        <input type="hidden" name="tab" value="plan" />
        <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <label htmlFor="explore-search" className="sr-only">
          Bạn muốn đi đâu?
        </label>
        <input
          id="explore-search"
          name="den"
          placeholder="Tìm địa chỉ, nơi muốn đến"
          autoComplete="off"
          onChange={(e) => {
            setText(e.target.value)
            setFocused(true)
          }}
          onFocus={(e) => {
            setText(e.target.value)
            setFocused(true)
          }}
          // Leave time for a tap on a suggestion to register before the list closes.
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <button
          type="submit"
          className="h-11 rounded-xl bg-passenger px-4 text-sm font-semibold text-passenger-foreground hover:bg-passenger/90"
        >
          Tìm
        </button>
        <PlaceList label="Gợi ý điểm đến" places={suggestions} onPick={(place) => onPlan(place.name, place)} className="top-full mt-2" />
      </form>

      <div className="flex w-fit max-w-full gap-2 overflow-x-auto pb-2 [@media(max-height:500px)]:hidden">
        {QUICK_PLACES.map((place) => (
          <a
            key={place.label}
            href={`/hanh-khach?tab=plan&den=${encodeURIComponent(place.destination)}`}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return
              e.preventDefault()
              onPlan(place.destination)
            }}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border bg-white px-4 py-2 text-sm font-medium shadow-md hover:border-passenger hover:text-passenger"
          >
            <place.icon className="size-4 text-passenger" aria-hidden="true" />
            {place.label}
          </a>
        ))}
      </div>
    </div>
  )
}
