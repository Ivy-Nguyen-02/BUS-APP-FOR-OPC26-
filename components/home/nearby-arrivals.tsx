'use client'

import Link from 'next/link'
import { ChevronRight, MapPin } from 'lucide-react'
import { RouteBadge } from '@/components/passenger/normal/route-badge'
import { NEARBY_STOPS } from '@/lib/bus-data'
import { etaLabel, stationArrivals } from '@/lib/live-arrivals'
import { useNow } from '@/lib/use-now'
import { useSettled, useStations } from '@/lib/use-stations'
import { cn } from '@/lib/utils'

const STOP = NEARBY_STOPS[0]
const STOP_IDS = [STOP.id]

/**
 * Buses about to call at the nearest stop, the same list the passenger app shows.
 * Each row opens the passenger app already following that bus.
 */
export function NearbyArrivals({ max = 4, className }: { max?: number; className?: string }) {
  const stations = useSettled(useStations(STOP_IDS, { city: true, brief: true }), STOP.id)
  const now = useNow(1000)
  const loaded = stations[STOP.id]
  const arrivals = loaded && now !== null ? stationArrivals(loaded.lines, STOP.id, now).slice(0, max) : null

  return (
    <section aria-labelledby="nearby-arrivals-heading" className={cn('rounded-3xl border-2 border-passenger/25 bg-white p-5 shadow-sm', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-passenger-soft text-passenger">
            <MapPin className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="nearby-arrivals-heading" className="font-bold">
              Xe sắp đến · {STOP.name}
            </h2>
            <p className="text-sm text-muted-foreground">
              {STOP.street} · {STOP.distance}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 pt-1 text-xs font-medium text-passenger">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-passenger opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-passenger" />
          </span>
          {loaded?.real ? 'Xe thật' : 'Mô phỏng'}
        </span>
      </div>

      {arrivals === null ? (
        <p className="mt-4 rounded-xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">Đang tải xe sắp đến…</p>
      ) : arrivals.length === 0 ? (
        <p className="mt-4 rounded-xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">Chưa có tuyến nào đón khách tại trạm này.</p>
      ) : (
        <ul className="mt-4 flex flex-col divide-y rounded-xl bg-muted/60">
          {arrivals.map((arrival) => (
            <li key={arrival.lineKey}>
              <Link
                href={`/hanh-khach?tram=${encodeURIComponent(STOP.id)}&xe=${encodeURIComponent(arrival.lineKey)}`}
                aria-label={`Theo dõi xe ${arrival.route} đi ${arrival.headsign}, ${etaLabel(arrival)}`}
                className="flex min-h-12 items-center justify-between gap-3 px-3 py-2.5 hover:bg-muted"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <RouteBadge number={arrival.route} />
                  <span className="min-w-0 truncate text-sm text-muted-foreground">Đi {arrival.headsign}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className={cn('text-lg font-bold tabular-nums', arrival.status !== 'scheduled' ? 'text-amber-600' : 'text-passenger')}>
                    {etaLabel(arrival)}
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Tuyến và trạm lấy từ dữ liệu xe buýt thành phố. {loaded?.real ? 'Giờ đến theo hệ thống xe buýt thành phố.' : 'Giờ đến đang được mô phỏng.'}</p>
    </section>
  )
}
