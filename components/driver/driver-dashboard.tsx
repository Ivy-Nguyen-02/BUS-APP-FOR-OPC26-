'use client'

import { useMemo } from 'react'
import { Gauge, LocateOff, Loader2, TriangleAlert } from 'lucide-react'
import { BusMap, type MapStop } from '@/components/map'
import type { DriverProfile } from '@/lib/driver-auth'
import type { SimRoute } from '@/lib/route-geometry'
import { simulatedRequests, useDriverTrip, type TrafficLevel } from '@/lib/use-driver-trip'
import { useGeolocation, type GpsStatus } from '@/lib/use-geolocation'
import { useLiveStatus } from '@/lib/use-live-status'
import { useTripSimulation } from '@/lib/use-trip-simulation'
import { cn } from '@/lib/utils'
import { AssistanceList, LivePanel, useAssistanceAlert } from './live-panel'
import { QuickActions } from './quick-actions'
import { StatusBar } from './status-bar'
import { StopAssistant, type DriverStop } from './stop-assistant'

const TRAFFIC_LABEL: Record<TrafficLevel, string> = { free: 'Thông thoáng', busy: 'Đông xe', jam: 'Ùn tắc' }
const TRAFFIC_DOT: Record<TrafficLevel, string> = { free: 'bg-traffic-free', busy: 'bg-traffic-busy', jam: 'bg-traffic-jam' }

const GPS_MESSAGE: Record<Exclude<GpsStatus, 'active'>, { title: string; body: string }> = {
  pending: {
    title: 'Đang lấy vị trí GPS…',
    body: 'Nếu trình duyệt hỏi quyền truy cập vị trí, hãy chọn “Cho phép”.',
  },
  denied: {
    title: 'Chưa được cấp quyền vị trí',
    body: 'Bật quyền vị trí cho trang này trong cài đặt trình duyệt, rồi tải lại trang.',
  },
  unavailable: {
    title: 'Không lấy được vị trí',
    body: 'Kiểm tra GPS / dịch vụ định vị của thiết bị đã bật, rồi tải lại trang.',
  },
  unsupported: {
    title: 'Thiết bị không hỗ trợ GPS',
    body: 'Trình duyệt này không cung cấp định vị. Hãy dùng Chrome hoặc Safari bản mới.',
  },
  insecure: {
    title: 'GPS bị chặn do kết nối không bảo mật',
    body: 'Trình duyệt chỉ cho dùng GPS trên HTTPS hoặc localhost. Hãy mở trang qua địa chỉ HTTPS.',
  },
}

function formatMeters(m: number) {
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`
}

export function DriverDashboard({ driver, route }: { driver: DriverProfile; route: SimRoute }) {
  const gps = useGeolocation()
  const fix = gps.fix
  const gpsTrip = useDriverTrip(route, fix)
  // Without a GPS fix the screen runs the demo trip, and says so.
  const sim = useTripSimulation(route)
  const trip = fix ? gpsTrip : { ...sim, offRoute: false, offRouteMeters: null }
  const position = fix?.position ?? sim.position
  const speedKmh = !fix ? sim.speedKmh : gps.stale ? null : fix.speedKmh
  const live = useLiveStatus('/api/driver/live')
  const assistance = useMemo(() => live?.assistance ?? [], [live])

  useAssistanceAlert(assistance)

  // Camera counts and riders' own confirmations replace the simulated values wherever there are any.
  const stops = trip.stops.map((s, i): typeof s & DriverStop => {
    const camera = live?.stops[s.id]
    const boarding = live?.boarding?.[s.id]
    const assisted = assistance.some((a) => a.stopId === s.id)
    const requests = simulatedRequests(i, trip.stops.length)
    const confirmed = boarding && (boarding.riders > 0 || boarding.noRiders)
    return {
      ...s,
      waiting: camera?.waiting ?? s.waiting,
      fromCamera: Boolean(camera),
      cameraBlocked: camera?.cameraBlocked ?? false,
      assisted,
      boarding,
      pickupRequested: assisted || (confirmed ? boarding.riders > 0 : requests.pickupRequested),
      alightRequested: requests.alightRequested,
    }
  })
  const nextStop = stops[trip.nextStop.order]

  const mapStops: MapStop[] = useMemo(
    () =>
      stops.map((s) => ({
        id: s.id,
        name: s.passed ? s.name : `${s.name} · ${s.waiting} người chờ`,
        position: s.position,
        badge: s.passed ? undefined : String(s.waiting),
        tone: s.passed ? 'muted' : 'driver',
        highlight: s.id === nextStop.id,
      })),
    // Recompute only when the visible stop data changes, not on every GPS fix.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nextStop.id, stops.map((s) => `${s.id}${s.waiting}${s.passed}`).join()],
  )

  const gpsMessage = gps.status === 'active' ? null : GPS_MESSAGE[gps.status]

  return (
    <div className="flex min-h-dvh flex-col bg-muted/40 lg:h-dvh">
      <StatusBar
        route={driver.route}
        vehicle={driver.vehicle}
        driverName={driver.displayName}
        gpsStatus={gps.status}
        gpsStale={gps.stale}
        gpsAccuracy={fix?.accuracy ?? null}
        cameraLive={Boolean(live?.vehicles[driver.vehicleId])}
      />

      <main className="flex flex-1 flex-col gap-3 p-3 lg:min-h-0 lg:flex-row">
        {/* On a phone the column on the right is far below the map. */}
        <div className="lg:hidden">
          <AssistanceList requests={assistance} />
        </div>
        <section aria-label="Bản đồ lộ trình thông minh" className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
          <div className="relative h-[38dvh] min-h-72 overflow-hidden rounded-2xl border bg-white lg:h-auto lg:min-h-0 lg:flex-1">
            <BusMap
              zoomPosition={null}
              center={position}
              zoom={16}
              segments={trip.segments}
              stops={mapStops}
              bus={{ position, label: driver.route }}
              radiusMeters={1500}
              follow={position}
            />

            {gpsMessage && (
              <div className="absolute inset-x-3 top-3 z-[500] mx-auto flex max-w-md items-start gap-3 rounded-2xl bg-white/95 p-4 shadow-lg backdrop-blur" role="status">
                {gps.status === 'pending' ? (
                  <Loader2 className="mt-0.5 size-6 shrink-0 animate-spin text-driver" aria-hidden="true" />
                ) : (
                  <LocateOff className="mt-0.5 size-6 shrink-0 text-red-600" aria-hidden="true" />
                )}
                <div>
                  <p className="font-bold">{gpsMessage.title}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{gpsMessage.body}</p>
                  <p className="mt-0.5 text-sm font-semibold">Xe trên bản đồ đang chạy mô phỏng.</p>
                </div>
              </div>
            )}

            {fix && (trip.offRoute || gps.stale) && (
              <div className="absolute inset-x-3 top-3 z-[500] mx-auto flex max-w-md items-start gap-3 rounded-2xl bg-amber-100 p-4 text-amber-950 shadow-lg lg:right-auto lg:max-w-sm" role="alert">
                <TriangleAlert className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
                <div className="text-sm">
                  {trip.offRoute && (
                    <p className="font-bold">
                      Xe đang ngoài tuyến {driver.route} · cách tuyến {formatMeters(trip.offRouteMeters ?? 0)}
                    </p>
                  )}
                  {gps.stale && <p className="font-bold">Tín hiệu GPS bị gián đoạn, vị trí có thể đã cũ.</p>}
                </div>
              </div>
            )}

            {fix && !trip.offRoute && !gps.stale && (
              <div className="pointer-events-none absolute right-3 top-3 z-[400] flex flex-col items-end gap-2">
                <div className="pointer-events-auto rounded-xl bg-white/95 p-3 shadow-md backdrop-blur">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Giao thông phía trước (mô phỏng)</p>
                  <p className="mt-1 flex items-center gap-2 text-lg font-extrabold">
                    <span className={cn('size-3 rounded-full', TRAFFIC_DOT[trip.levelAtBus])} aria-hidden="true" />
                    {TRAFFIC_LABEL[trip.levelAtBus]}
                  </p>
                  <div className="mt-2 flex gap-1" aria-hidden="true">
                    {trip.trafficAhead.map((level, i) => (
                      <span key={i} className={cn('h-1.5 w-8 rounded-full', TRAFFIC_DOT[level])} />
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="absolute bottom-3 right-3 z-[400] flex items-center gap-2 rounded-xl bg-white/95 px-3 py-2 shadow-md backdrop-blur">
              <Gauge className="size-5 text-driver" aria-hidden="true" />
              <span className="text-lg font-extrabold tabular-nums">
                {speedKmh != null ? Math.round(speedKmh) : '--'}
              </span>
              <span className="text-xs text-muted-foreground">km/h</span>
            </div>

            <ul className="absolute bottom-3 left-3 z-[400] flex max-w-[60%] flex-wrap gap-x-3 gap-y-1 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold shadow-md backdrop-blur">
              {(['free', 'busy', 'jam'] as const).map((level) => (
                <li key={level} className="flex items-center gap-1.5">
                  <span className={cn('h-1.5 w-5 rounded-full', TRAFFIC_DOT[level])} aria-hidden="true" />
                  {TRAFFIC_LABEL[level]}
                </li>
              ))}
              <li className="flex items-center gap-1.5 text-muted-foreground">
                <span className="size-3 rounded-full border-2 border-dashed border-driver" aria-hidden="true" />
                Bán kính 1,5 km
              </li>
            </ul>
          </div>

          <QuickActions position={fix && !gps.stale ? fix.position : null} />
        </section>

        <aside className="flex flex-col gap-3 lg:w-[380px] lg:overflow-y-auto">
          <div className="hidden lg:block">
            <AssistanceList requests={assistance} />
          </div>
          <StopAssistant nextStop={nextStop} stops={stops} atStop={!fix && sim.atStop} />
          <LivePanel vehicle={live?.vehicles[driver.vehicleId]} />
        </aside>
      </main>
    </div>
  )
}
