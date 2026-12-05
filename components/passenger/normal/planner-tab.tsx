'use client'

import { useState } from 'react'
import { ArrowUpDown, ChevronRight, Clock, Footprints, Info, Ticket } from 'lucide-react'
import type { LatLng } from '@/lib/bus-data'
import {
  planTrips,
  walkOnlyMinutes,
  type RouteNetwork,
  type TripEndpoint,
  type TripOption,
} from '@/lib/hcmc-routes'
import { CROWD_LABEL, crowdLevel, simulatedWaiting, useCrowdClock } from '@/lib/crowd-sim'
import { cn } from '@/lib/utils'
import { BusLoadPanel } from './bus-load-panel'
import { PlaceInput, type PlaceValue } from './place-input'
import { RouteBadge } from './route-badge'

type Props = {
  network: RouteNetwork
  /** Passenger position (real GPS, or the fallback point when there is none). */
  here: LatLng
  hereIsGps: boolean
  initialDestination: PlaceValue | null
  selectedTripId: string | null
  onSelectTrip: (trip: TripOption | null, origin: TripEndpoint | null, dest: TripEndpoint | null) => void
}

const fmtVnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`

function endpoint(v: PlaceValue, here: LatLng): TripEndpoint {
  if (v.kind === 'gps') return { label: 'Vị trí của bạn', point: here }
  return { label: v.place.name, point: v.place.stops[0].position, stopIds: v.place.stops.map((s) => s.osmId) }
}

export function PlannerTab({ network, here, hereIsGps, initialDestination, selectedTripId, onSelectTrip }: Props) {
  const [from, setFrom] = useState<PlaceValue | null>({ kind: 'gps' })
  const [to, setTo] = useState<PlaceValue | null>(initialDestination)
  const [result, setResult] = useState<{
    origin: TripEndpoint
    dest: TripEndpoint
    trips: TripOption[]
    walkMin: number
  } | null>(() => (initialDestination ? compute({ kind: 'gps' }, initialDestination) : null))

  function compute(f: PlaceValue, t: PlaceValue) {
    const origin = endpoint(f, here)
    const dest = endpoint(t, here)
    return { origin, dest, trips: planTrips(network, origin, dest), walkMin: walkOnlyMinutes(origin, dest) }
  }

  function submit() {
    if (!from || !to) return
    const r = compute(from, to)
    setResult(r)
    onSelectTrip(r.trips[0] ?? null, r.origin, r.dest)
  }

  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        className="rounded-2xl border bg-white p-4 shadow-sm"
      >
        <div className="flex items-center gap-3">
          <div className="flex flex-1 flex-col gap-2">
            <PlaceInput
              network={network}
              value={from}
              onChange={setFrom}
              label="Điểm đi"
              placeholder="Điểm đi: vị trí của bạn hoặc tên trạm"
              allowGps
              icon="origin"
            />
            <PlaceInput
              network={network}
              value={to}
              onChange={setTo}
              label="Điểm đến"
              placeholder="Điểm đến: gõ tên trạm, ví dụ Suối Tiên"
              allowGps
              icon="destination"
            />
          </div>
          <button
            type="button"
            aria-label="Đổi điểm đi và điểm đến"
            onClick={() => {
              setFrom(to)
              setTo(from)
            }}
            className="flex size-10 shrink-0 items-center justify-center rounded-full border hover:border-passenger hover:text-passenger"
          >
            <ArrowUpDown className="size-4" aria-hidden="true" />
          </button>
        </div>
        {from?.kind === 'gps' && !hereIsGps && (
          <p className="mt-2 text-xs text-amber-700">Chưa có GPS: “Vị trí của bạn” đang tạm lấy khu vực ĐH Bách khoa.</p>
        )}
        <button
          type="submit"
          disabled={!from || !to}
          className="mt-4 h-11 w-full rounded-xl bg-passenger font-semibold text-passenger-foreground hover:bg-passenger/90 disabled:opacity-50"
        >
          Tìm đường
        </button>
      </form>

      {!result && (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Chọn điểm đến để xem lộ trình trên các tuyến 8, 50 và 52.
        </p>
      )}

      {result && (
        <section aria-labelledby="options-heading" className="flex flex-col gap-3">
          <h2 id="options-heading" className="text-lg font-bold">
            Lộ trình đến <span className="text-passenger">{result.dest.label}</span>
          </h2>

          {result.walkMin <= 12 && (
            <p className="flex items-center gap-2 rounded-2xl border bg-white p-4 text-sm">
              <Footprints className="size-5 shrink-0 text-passenger" aria-hidden="true" />
              Điểm đến rất gần: đi bộ khoảng <b>{result.walkMin} phút</b>.
            </p>
          )}

          {result.trips.length === 0 ? (
            <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              Không tìm được lộ trình bằng tuyến 8, 50 hoặc 52 (tối đa 1 lần chuyển, đi bộ tới trạm không quá 1,2 km).
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {result.trips.map((trip, index) => (
                <li key={trip.id}>
                  <TripCard
                    trip={trip}
                    recommended={index === 0}
                    selected={trip.id === selectedTripId}
                    onSelect={() => onSelectTrip(trip, result.origin, result.dest)}
                  />
                </li>
              ))}
            </ul>
          )}

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            Thời gian là ước tính theo quãng đường, tốc độ xe buýt trung bình và tần suất chuyến; chưa có dữ liệu xe thời gian
            thực.
          </p>
        </section>
      )}
    </div>
  )
}

function TripCard({ trip, recommended, selected, onSelect }: { trip: TripOption; recommended: boolean; selected: boolean; onSelect: () => void }) {
  const crowdNow = useCrowdClock()
  const walkTotal = trip.walkStartMin + trip.walkTransferMin + trip.walkEndMin
  return (
    <article
      className={cn(
        'overflow-hidden rounded-2xl border bg-white shadow-sm transition-colors',
        selected && 'border-passenger ring-2 ring-passenger/20',
      )}
    >
      <button type="button" onClick={onSelect} aria-expanded={selected} className="w-full p-4 text-left">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Footprints className="size-4 text-muted-foreground" aria-label="Đi bộ" />
            {trip.legs.map((leg) => (
              <span key={leg.direction.key} className="flex items-center gap-1.5">
                <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <RouteBadge number={leg.route.display} />
              </span>
            ))}
            <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <Footprints className="size-4 text-muted-foreground" aria-label="Đi bộ" />
          </div>
          <p className="shrink-0 text-xl font-bold tabular-nums">
            ~{trip.totalMin}
            <span className="ml-1 text-sm font-medium text-muted-foreground">phút</span>
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Footprints className="size-3.5" aria-hidden="true" />
            {walkTotal} phút đi bộ
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Ticket className="size-3.5" aria-hidden="true" />
            {fmtVnd(trip.fareVnd)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-3.5" aria-hidden="true" />
            {trip.legs.length === 1 ? 'Đi thẳng' : '1 lần chuyển tuyến'}
          </span>
          {recommended && (
            <span className="rounded-full bg-passenger-soft px-2 py-0.5 text-xs font-semibold text-passenger">Đề xuất</span>
          )}
        </div>
      </button>

      {selected && (
        <ol className="flex flex-col gap-3 border-t bg-muted/40 p-4 text-sm">
          {trip.walkStartMin > 0 && (
            <li>
              <Step icon="walk">
                Đi bộ khoảng {trip.walkStartMin} phút đến trạm <b>{trip.legs[0].direction.stops[trip.legs[0].fromIndex].name}</b>
              </Step>
            </li>
          )}
          {trip.legs.map((leg, i) => (
            <li key={leg.direction.key} className="flex flex-col gap-3">
              {i > 0 && (
                <Step icon="walk">
                  {trip.walkTransferMin > 0 ? `Đi bộ khoảng ${trip.walkTransferMin} phút sang ` : 'Chuyển xe tại '}
                  trạm <b>{leg.direction.stops[leg.fromIndex].name}</b>
                </Step>
              )}
              <Step icon="bus" route={leg.route.display}>
                Lên xe <b>{leg.route.display}</b> hướng <b>{leg.direction.to}</b> tại <b>{leg.direction.stops[leg.fromIndex].name}</b>{' '}
                (chờ khoảng {leg.waitMin} phút)
                {crowdNow !== null && (
                  <>
                    <br />
                    <span className="text-muted-foreground">
                      Tại trạm: {simulatedWaiting(leg.direction.stops[leg.fromIndex].osmId, crowdNow)} người đang chờ ·{' '}
                      {CROWD_LABEL[crowdLevel(simulatedWaiting(leg.direction.stops[leg.fromIndex].osmId, crowdNow))]} (Camera AI)
                    </span>
                  </>
                )}
                <br />
                <span className="text-muted-foreground">
                  Đi {leg.toIndex - leg.fromIndex} trạm (khoảng {leg.rideMin} phút), xuống tại{' '}
                  <b className="text-foreground">{leg.direction.stops[leg.toIndex].name}</b>
                </span>
                {crowdNow !== null && (
                  <BusLoadPanel
                    routeRef={leg.route.ref}
                    routeDisplay={leg.route.display}
                    directionKey={leg.direction.key}
                    stopId={leg.direction.stops[leg.fromIndex].osmId}
                    now={crowdNow}
                  />
                )}
              </Step>
            </li>
          ))}
          {trip.walkEndMin > 0 && (
            <li>
              <Step icon="walk">Đi bộ khoảng {trip.walkEndMin} phút đến nơi</Step>
            </li>
          )}
        </ol>
      )}
    </article>
  )
}

function Step({ icon, route, children }: { icon: 'walk' | 'bus'; route?: string; children: React.ReactNode }) {
  const content = (
    <>
      {icon === 'walk' ? (
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-muted-foreground">
          <Footprints className="size-4" aria-hidden="true" />
        </span>
      ) : (
        <RouteBadge number={route ?? ''} className="h-7 min-w-9 shrink-0" />
      )}
      <div className="min-w-0 flex-1 leading-snug">{children}</div>
    </>
  )
  return <div className="flex items-start gap-3">{content}</div>
}
