'use client'

import { Footprints, GraduationCap, Landmark, LocateOff, MapPin, Search, Trees, Umbrella, Users } from 'lucide-react'
import type { LatLng } from '@/lib/bus-data'
import { CROWD_LABEL, crowdLevel, simulatedWaiting, useCrowdClock, type CrowdLevel } from '@/lib/crowd-sim'
import { cn } from '@/lib/utils'
import { formatHeadway, nearestStops, searchPlaces, type Place, type RouteNetwork } from '@/lib/hcmc-routes'
import type { GpsStatus } from '@/lib/use-geolocation'
import { RouteBadge } from './route-badge'
import type { RouteSelection } from './routes-tab'

const QUICK_PLACES = [
  { label: 'Bến Thành', icon: Landmark, query: 'Bến Thành' },
  { label: 'ĐH Quốc gia', icon: GraduationCap, query: 'Đại học Quốc gia' },
  { label: 'ĐH Bách khoa', icon: GraduationCap, query: 'Đại học Bách Khoa' },
  { label: 'Suối Tiên', icon: Trees, query: 'Suối Tiên' },
]

/** Beyond this, the passenger is not near any of the three routes. */
const FAR_METERS = 3000
const WALK_M_PER_MIN = 75

type Props = {
  network: RouteNetwork
  here: LatLng
  gpsStatus: GpsStatus
  onPlan: (place: Place | null) => void
  onSelectRoute: (selection: RouteSelection) => void
}

function formatDistance(m: number) {
  return m >= 1000 ? `${(m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km` : `${Math.round(m / 10) * 10} m`
}

const GPS_NOTE: Partial<Record<GpsStatus, string>> = {
  pending: 'Đang lấy vị trí của bạn… Tạm hiển thị quanh ĐH Bách khoa.',
  denied: 'Bạn chưa cho phép truy cập vị trí. Đang hiển thị quanh ĐH Bách khoa.',
  unavailable: 'Không lấy được vị trí. Đang hiển thị quanh ĐH Bách khoa.',
  unsupported: 'Trình duyệt không hỗ trợ định vị. Đang hiển thị quanh ĐH Bách khoa.',
  insecure: 'Định vị cần kết nối HTTPS. Đang hiển thị quanh ĐH Bách khoa.',
}

const CROWD_STYLE: Record<CrowdLevel, string> = {
  low: 'bg-passenger-soft text-passenger',
  medium: 'bg-amber-50 text-amber-700',
  high: 'bg-red-50 text-red-700',
}

function CrowdBadge({ waiting }: { waiting: number }) {
  const level = crowdLevel(waiting)
  return (
    <span
      className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold', CROWD_STYLE[level])}
      title="Số người đang chờ tại trạm (Camera AI)"
    >
      <Users className="size-3.5" aria-hidden="true" />
      {waiting} đang chờ · {CROWD_LABEL[level]}
    </span>
  )
}

export function ExploreTab({ network, here, gpsStatus, onPlan, onSelectRoute }: Props) {
  const crowdNow = useCrowdClock()
  const nearby = nearestStops(network, here, 6)
  const far = nearby.length > 0 && nearby[0].meters > FAR_METERS

  return (
    <div className="flex flex-col gap-6">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const value = new FormData(e.currentTarget).get('q')?.toString() ?? ''
          onPlan(searchPlaces(network, value, 1)[0] ?? null)
        }}
        className="flex items-center gap-2 rounded-2xl border bg-white p-1.5 pl-4 shadow-sm focus-within:border-passenger focus-within:ring-2 focus-within:ring-passenger/20"
      >
        <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <label htmlFor="explore-search" className="sr-only">
          Bạn muốn đi đâu?
        </label>
        <input
          id="explore-search"
          name="q"
          placeholder="Bạn muốn đi đâu? Gõ tên trạm…"
          className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <button
          type="submit"
          className="h-10 rounded-xl bg-passenger px-4 text-sm font-semibold text-passenger-foreground hover:bg-passenger/90"
        >
          Tìm
        </button>
      </form>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {QUICK_PLACES.map((place) => (
          <button
            key={place.label}
            type="button"
            onClick={() => onPlan(searchPlaces(network, place.query, 1)[0] ?? null)}
            className="inline-flex shrink-0 items-center gap-2 rounded-full border bg-white px-4 py-2 text-sm font-medium hover:border-passenger hover:text-passenger"
          >
            <place.icon className="size-4 text-passenger" aria-hidden="true" />
            {place.label}
          </button>
        ))}
      </div>

      <section aria-labelledby="nearby-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="nearby-heading" className="text-lg font-bold">
            Trạm gần bạn
          </h2>
          {gpsStatus === 'active' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-passenger">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-passenger opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-passenger" />
              </span>
              Theo GPS
            </span>
          )}
        </div>

        {GPS_NOTE[gpsStatus] && (
          <p className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
            <LocateOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {GPS_NOTE[gpsStatus]}
          </p>
        )}
        {far && (
          <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
            Bạn đang ở xa các tuyến 8, 50, 52. Trạm gần nhất cách {formatDistance(nearby[0].meters)}.
          </p>
        )}

        <ul className="flex flex-col gap-3">
          {nearby.map(({ stop, meters }) => (
            <li key={stop.osmId} className="rounded-2xl border bg-white p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-passenger-soft text-passenger">
                  <MapPin className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold leading-snug">{stop.name}</h3>
                    {crowdNow !== null && <CrowdBadge waiting={simulatedWaiting(stop.osmId, crowdNow)} />}
                  </div>
                  <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                    <span>{formatDistance(meters)}</span>
                    {!far && (
                      <span className="inline-flex items-center gap-1">
                        <Footprints className="size-3.5" aria-hidden="true" />
                        {Math.max(1, Math.round((meters * 1.3) / WALK_M_PER_MIN))} phút đi bộ
                      </span>
                    )}
                    {stop.amenities.includes('shelter') && (
                      <span className="inline-flex items-center gap-1">
                        <Umbrella className="size-3.5" aria-hidden="true" />
                        Có mái che
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <ul className="mt-3 flex flex-col divide-y rounded-xl bg-muted/60">
                {stop.services.map(({ direction }) => {
                  const route = network.routes.find((r) => r.ref === direction.routeRef)!
                  return (
                    <li key={direction.key}>
                      <button
                        type="button"
                        onClick={() => onSelectRoute({ ref: route.ref, direction: route.directions.indexOf(direction) })}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted"
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <RouteBadge number={route.display} />
                          <span className="truncate text-sm">
                            Đi <b>{direction.to}</b>
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{formatHeadway(route.headway)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          Số người chờ đo bằng Camera AI tại trạm (hiện là dữ liệu giả lập). Chưa có dữ liệu xe thời gian thực, nên tần suất
          hiển thị là lịch chạy của tuyến.
        </p>
      </section>
    </div>
  )
}
