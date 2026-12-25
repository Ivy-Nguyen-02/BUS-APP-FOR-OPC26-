'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { BusFront, Compass, QrCode, Route, Star, UserRound, type LucideIcon } from 'lucide-react'
import { AccessibilityToggle } from '@/components/accessibility-toggle'
import { BusMap, type MapSegment, type MapStop } from '@/components/map'
import { SwitchRoleButton } from '@/components/switch-role-button'
import { MAP_COLORS, NEARBY_STOPS, type BusRoute, type LatLng } from '@/lib/bus-data'
import { lineArrivals, liveBuses, type PreparedLine } from '@/lib/live-arrivals'
import { useLiveStatus } from '@/lib/use-live-status'
import { useNearby } from '@/lib/use-nearby'
import { useNow } from '@/lib/use-now'
import { useStations } from '@/lib/use-stations'
import { DEFAULT_HELP_MESSAGE } from '@/lib/speech'
import { cn } from '@/lib/utils'
import { ExploreTab } from './explore-tab'
import { PlannerTab, type ShownPlan } from './planner-tab'
import { RoutesTab, type RouteDetail } from './routes-tab'
import { StopPanel } from './stop-panel'
import { TrackingPanel, type Tracking } from './tracking-panel'

type Tab = 'explore' | 'plan' | 'routes' | 'favorites'

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'explore', label: 'Khám phá', icon: Compass },
  { id: 'plan', label: 'Tìm đường', icon: Route },
  { id: 'routes', label: 'Tuyến xe', icon: BusFront },
  { id: 'favorites', label: 'Yêu thích', icon: Star },
]

const DEFAULT_IDS = NEARBY_STOPS.map((s) => s.id)

/** Where to open the app, from the link that led here (home screen shortcuts). */
export type PassengerStart = { tab?: Tab; destination?: string; tracking?: Tracking }

/** The buses still on their way to a stop, not the ones that have passed it. */
function incomingBuses(p: PreparedLine, stopId: string, now: number) {
  const coming = new Set(lineArrivals(p, stopId, now).slice(0, 1).map((a) => a.busId))
  return liveBuses(p, now).filter((b) => coming.has(b.id))
}

export function NormalPassenger({ routes, start }: { routes: BusRoute[]; start?: PassengerStart }) {
  const live = useLiveStatus()
  const { here, fromGps, stops: nearby, note } = useNearby()
  const waitingKey = nearby.map((s) => `${s.id}:${live?.stops[s.id]?.waiting ?? s.waiting}`).join()
  const nearbyMarkers: MapStop[] = useMemo(
    () =>
      nearby.map((s) => ({
        id: s.id,
        name: `${s.name} · ${live?.stops[s.id]?.waiting ?? s.waiting} người đang chờ`,
        position: s.position,
      })),
    // Rebuild markers only when the stops or a waiting count change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [waitingKey],
  )

  // Once the rider's position is known, move the map from the default area to them.
  const nearbyKey = fromGps ? nearby.map((s) => s.id).join() : null
  const nearbyFit = useMemo(
    () => (nearbyKey ? [here, ...nearby.slice(0, 3).map((s) => s.position)] : undefined),
    // Refit only when the stops around the rider change, not on every GPS fix.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nearbyKey],
  )

  const [tab, setTab] = useState<Tab>(start?.tracking ? 'explore' : (start?.tab ?? 'explore'))
  const [destination, setDestination] = useState(start?.destination ?? '')
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null)
  const [routeDirection, setRouteDirection] = useState(0)
  // The trip option opened in the planner, drawn on the map while that tab is in front.
  const [shownPlan, setShownPlan] = useState<ShownPlan | null>(null)

  // Shape and stops of the selected route, from /api/routes/<number> (both directions).
  const [routeDetail, setRouteDetail] = useState<RouteDetail | null>(null)
  useEffect(() => {
    if (!selectedRoute) return
    const controller = new AbortController()
    fetch(`/api/routes/${encodeURIComponent(selectedRoute)}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<RouteDetail>) : null))
      .then((detail) => setRouteDetail(detail))
      .catch(() => {})
    return () => controller.abort()
  }, [selectedRoute])
  const shownRoute = routeDetail && routeDetail.number === selectedRoute ? routeDetail : null

  // A stop outside the nearby list cannot be followed here, so such a link just opens the app.
  const [tracking, setTracking] = useState<Tracking | null>(start?.tracking && DEFAULT_IDS.includes(start.tracking.stationId) ? start.tracking : null)
  // The stop opened from the map or a list, shown instead of the tab.
  const [openStop, setOpenStop] = useState<string | null>(null)
  const stationKey = nearby.map((s) => s.id).join('|')
  const stationIds = useMemo(() => stationKey.split('|'), [stationKey])
  const stations = useStations(stationIds, { city: true })
  // The stop being looked at or tracked, with all of its routes.
  const focusId = tracking?.stationId ?? openStop
  const focusIds = useMemo(() => (focusId ? [focusId] : []), [focusId])
  const focused = useStations(focusIds, { city: true, all: true })
  // Bus markers need a fast tick to move smoothly; the countdowns alone only need one per second.
  const now = useNow(focusId ? 250 : 1000)
  const tracked = tracking ? focused[tracking.stationId] : undefined
  const opened = openStop && !tracking ? focused[openStop] : undefined
  const trackedLine = tracked?.lines.find((p) => p.key === tracking?.lineKey)
  const fleet =
    now === null ? undefined : trackedLine ? liveBuses(trackedLine, now) : opened ? opened.lines.flatMap((p) => incomingBuses(p, opened.station.id, now)) : undefined
  const awaited = tracked && trackedLine && now !== null ? lineArrivals(trackedLine, tracked.station.id, now)[0] : undefined
  const awaitedTrip = awaited?.tripKey

  // Frame the rider, the stop and the awaited bus once per bus, so the map does not jump while it drives.
  const trackingFit = useMemo(() => {
    if (!tracked) return undefined
    const bus = fleet?.find((b) => b.id === awaited?.busId)
    return [here, tracked.station.position, ...(bus ? [bus.position] : [])]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracked?.station.id, awaitedTrip])
  const openedStation = opened?.station
  const showStop = openStop !== null && !tracking

  const { segments, stops, fitTo } = useMemo(() => {
    if (tracked && trackedLine) {
      const marker: MapStop = {
        id: tracked.station.id,
        name: `Trạm ${tracked.station.name}`,
        position: tracked.station.position,
        tone: 'driver',
        highlight: true,
      }
      return {
        segments: [{ positions: trackedLine.points, color: trackedLine.line.color ?? MAP_COLORS.passenger, weight: 6 }],
        stops: [marker],
        fitTo: trackingFit,
      }
    }
    if (openedStation) {
      return {
        segments: [] as MapSegment[],
        stops: [{ id: openedStation.id, name: `Trạm ${openedStation.name}`, position: openedStation.position, tone: 'driver' as const, highlight: true }],
        // Two corners about 1 km around the stop.
        fitTo: [
          [openedStation.position[0] - 0.006, openedStation.position[1] - 0.006],
          [openedStation.position[0] + 0.006, openedStation.position[1] + 0.006],
        ] as LatLng[],
      }
    }
    if (tab === 'plan' && shownPlan) {
      const { option, result } = shownPlan
      const walk = (positions: LatLng[]): MapSegment => ({ positions, color: '#475569', weight: 5, dashed: true })
      const first = option.legs[0]
      const last = option.legs[option.legs.length - 1]
      const marks: MapStop[] = option.legs.flatMap((leg) => [
        { id: `on-${leg.from.id}`, name: `Lên xe ${leg.route}: ${leg.from.name}`, position: leg.from.position, badge: leg.route },
        { id: `off-${leg.to.id}`, name: `Xuống xe ${leg.route}: ${leg.to.name}`, position: leg.to.position, tone: 'muted' as const },
      ])
      return {
        segments: [
          walk([result.from.position, first.from.position]),
          ...option.legs.map((leg) => ({ positions: leg.path, color: leg.color ?? MAP_COLORS.passenger, weight: 6 })),
          ...(option.legs[1] ? [walk([first.to.position, option.legs[1].from.position])] : []),
          walk([last.to.position, result.to.position]),
        ],
        stops: [...marks, { id: 'plan-destination', name: result.to.name, position: result.to.position, tone: 'driver' as const, highlight: true }],
        fitTo: [result.from.position, ...option.legs.flatMap((leg) => leg.path), result.to.position],
      }
    }
    if (!shownRoute || shownRoute.directions.length === 0) return { segments: [] as MapSegment[], stops: nearbyMarkers, fitTo: nearbyFit }
    const color = shownRoute.color ?? MAP_COLORS.passenger
    const line = (d: RouteDetail['directions'][number]): LatLng[] => d.shape ?? d.stops.map((st) => [st.lat, st.lng])
    // The chosen direction bold, the other faint underneath.
    const outbound = shownRoute.directions[routeDirection] ?? shownRoute.directions[0]
    const inbound = shownRoute.directions.find((d) => d !== outbound)
    return {
      segments: [
        ...(inbound ? [{ positions: line(inbound), color, weight: 4, opacity: 0.35 }] : []),
        { positions: line(outbound), color, weight: 6 },
      ],
      stops: outbound.stops.map((st) => ({ id: st.id, name: st.name, position: [st.lat, st.lng] as LatLng })),
      fitTo: [...line(outbound), ...(inbound ? line(inbound) : [])],
    }
  }, [shownRoute, routeDirection, nearbyMarkers, nearbyFit, tracked, trackedLine, trackingFit, openedStation, tab, shownPlan])

  function openStopPanel(id: string) {
    setTracking(null)
    setOpenStop(id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openTab(next: Tab) {
    setOpenStop(null)
    setTab(next)
  }

  function plan(value: string) {
    setOpenStop(null)
    setTracking(null)
    setShownPlan(null)
    setDestination(value)
    setTab('plan')
  }

  function track(stationId: string, lineKey: string) {
    setTracking({ stationId, lineKey })
    setTab('explore')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function pickRoute(route: string) {
    setSelectedRoute(route)
    setRouteDirection(0)
  }

  function selectRoute(route: string) {
    setOpenStop(null)
    setTracking(null)
    pickRoute(route)
    setTab('routes')
  }

  const routesTab = {
    routes,
    selectedRoute,
    onSelectRoute: pickRoute,
    detail: shownRoute,
    direction: routeDirection,
    onDirection: setRouteDirection,
    onOpenStop: openStopPanel,
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white lg:h-dvh">
      <header className="sticky top-0 z-[1100] border-b bg-white/95 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-passenger text-passenger-foreground">
              <BusFront className="size-5" aria-hidden="true" />
            </span>
            {/* The header holds five controls; on narrow phones the logo alone names the app. */}
            <div className="hidden leading-tight min-[430px]:block">
              <p className="font-extrabold tracking-tight">SmartBus</p>
              <p className="text-xs text-muted-foreground">Xin chào, hành khách</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/hanh-khach/ma-qr"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-passenger px-3 text-sm font-semibold text-passenger-foreground hover:bg-passenger/90"
            >
              <QrCode className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Mã QR đi xe</span>
              <span className="sr-only sm:hidden">Mã QR đi xe</span>
            </Link>
            <Link
              href="/hanh-khach/tai-khoan"
              aria-label="Tài khoản"
              className="inline-flex size-9 items-center justify-center rounded-xl border text-muted-foreground hover:text-foreground"
            >
              <UserRound className="size-4" aria-hidden="true" />
            </Link>
            <AccessibilityToggle onEnabledMessage={`Đã bật chế độ hỗ trợ khiếm thị. ${DEFAULT_HELP_MESSAGE}`} />
            <SwitchRoleButton tone="passenger" className="hidden sm:inline-flex" />
            <SwitchRoleButton tone="passenger" className="px-3 sm:hidden [&>span]:sr-only" />
          </div>
        </div>
        <nav aria-label="Mục chính" className="hidden border-t px-4 lg:block">
          <ul className="flex gap-1">
            {TABS.map((t) => (
              <li key={t.id}>
                <TabButton tab={t} active={tab === t.id} onClick={() => openTab(t.id)} layout="top" />
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row-reverse">
        <div className="relative h-[38dvh] shrink-0 lg:h-auto lg:flex-1">
          <BusMap center={here} zoom={16} segments={segments} stops={stops} onStopClick={openStop || tracking || (tab === 'plan' && shownPlan) ? undefined : openStopPanel} buses={fleet} user={fromGps ? here : undefined} fitTo={fitTo} />
          {selectedRoute && !tracking && !openStop && !(tab === 'plan' && shownPlan) && (
            <div className="pointer-events-none absolute left-14 top-3 z-[1000] rounded-full bg-white px-3 py-1.5 text-xs font-semibold shadow-md">
              Đang xem tuyến <span className="text-passenger">{selectedRoute}</span>
              {shownRoute && shownRoute.directions.length === 0 && ' · chưa có dữ liệu lộ trình'}
              {shownRoute?.directions[routeDirection] && ` · đi ${shownRoute.directions[routeDirection].headsign}`}
            </div>
          )}
        </div>

        <main className="flex-1 overflow-y-auto bg-muted/40 px-4 pb-28 pt-5 lg:w-[440px] lg:flex-none lg:border-r lg:pb-8">
          {tracking && tracked && now !== null && (
            <div className="mb-5">
              <TrackingPanel
                loaded={tracked}
                lineKey={tracking.lineKey}
                now={now}
                onStop={() => setTracking(null)}
                onViewRoute={selectRoute}
              />
            </div>
          )}
          {showStop && (
            <StopPanel key={openStop} loaded={opened} now={now} onClose={() => setOpenStop(null)} onTrack={track} />
          )}
          {!showStop && tab === 'explore' && <ExploreTab live={live} nearby={nearby} note={note} now={now} stations={stations} onPlan={plan} onTrack={track} onOpenStop={openStopPanel} />}
          {!showStop && tab === 'plan' && <PlannerTab key={destination} here={here} fromGps={fromGps} live={live} initialDestination={destination} onShow={setShownPlan} />}
          {!showStop && tab === 'routes' && <RoutesTab {...routesTab} />}
          {!showStop && tab === 'favorites' && (
            <div className="flex flex-col gap-3">
              <h2 className="text-lg font-bold">Tuyến yêu thích</h2>
              <RoutesTab {...routesTab} onlyFavorites />
            </div>
          )}
        </main>
      </div>

      <nav
        aria-label="Mục chính"
        className="fixed inset-x-0 bottom-0 z-[1100] border-t bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="grid grid-cols-4">
          {TABS.map((t) => (
            <li key={t.id}>
              <TabButton tab={t} active={tab === t.id} onClick={() => openTab(t.id)} layout="bottom" />
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

function TabButton({
  tab,
  active,
  onClick,
  layout,
}: {
  tab: (typeof TABS)[number]
  active: boolean
  onClick: () => void
  layout: 'top' | 'bottom'
}) {
  const Icon = tab.icon
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center font-medium transition-colors',
        layout === 'bottom'
          ? 'w-full flex-col gap-1 py-2.5 text-xs'
          : 'gap-2 border-b-2 px-4 py-3 text-sm',
        active
          ? layout === 'top'
            ? 'border-passenger text-passenger'
            : 'text-passenger'
          : layout === 'top'
            ? 'border-transparent text-muted-foreground hover:text-foreground'
            : 'text-muted-foreground',
      )}
    >
      <Icon className={cn('size-5', active && tab.id === 'favorites' && 'fill-passenger')} aria-hidden="true" />
      {tab.label}
    </button>
  )
}
