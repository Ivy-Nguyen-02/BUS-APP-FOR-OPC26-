'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { BusFront, Compass, LocateFixed, QrCode, Route, Star, TrafficCone, UserRound, type LucideIcon } from 'lucide-react'
import { AccessibilityToggle } from '@/components/accessibility-toggle'
import { BusMap, MapLoading, PreloadMap, type MapSegment, type MapStop } from '@/components/map'
import { directionColor, type BusRoute, type LatLng } from '@/lib/bus-data'
import { lineArrivals, liveBuses, type PreparedLine } from '@/lib/live-arrivals'
import type { Place } from '@/lib/plan-types'
import { TRAFFIC_LEVELS, TRAFFIC_MIN_ZOOM } from '@/lib/traffic'
import { useBack } from '@/lib/use-back'
import { useLiveStatus } from '@/lib/use-live-status'
import { LISTED_STOPS, useNearby } from '@/lib/use-nearby'
import { useMapStops, type MapView } from '@/lib/use-map-stops'
import { useNow } from '@/lib/use-now'
import { useWalkTo, useWalkWays } from '@/lib/use-walk-route'
import { planWalks } from '@/lib/walk-steps'
import { useSettled, useStationsState } from '@/lib/use-stations'
import { cn } from '@/lib/utils'
import { ExploreTab, MapSearch } from './explore-tab'
import { PlannerTab, type ShownPlan } from './planner-tab'
import { RoutesTab, type RouteDetail } from './routes-tab'
import { StopPanel } from './stop-panel'
import { TrackingPanel, type Tracking } from './tracking-panel'
import { askTheWay } from './walk-panel'

type Tab = 'explore' | 'plan' | 'routes' | 'favorites'

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'explore', label: 'Khám phá', icon: Compass },
  { id: 'plan', label: 'Tìm đường', icon: Route },
  { id: 'routes', label: 'Tuyến xe', icon: BusFront },
  { id: 'favorites', label: 'Yêu thích', icon: Star },
]


/** Where to open the app, from the link that led here (home screen shortcuts). */
const GPS_PATIENCE_MS = 1500

export type PassengerStart = { tab?: Tab; destination?: string; stopId?: string; tracking?: Tracking }

/** The buses still on their way to a stop, not the ones that have passed it. */
function incomingBuses(p: PreparedLine, stopId: string, now: number) {
  const coming = new Set(lineArrivals(p, stopId, now).slice(0, 1).map((a) => a.busId))
  return liveBuses(p, now).filter((b) => coming.has(b.id))
}

const TRAFFIC_DOT = { free: 'bg-traffic-free', busy: 'bg-traffic-busy', jam: 'bg-traffic-jam' }

export function NormalPassenger({ routes, start, name, hasTraffic }: { routes: BusRoute[]; start?: PassengerStart; name: string | null; hasTraffic: boolean }) {
  const [traffic, setTraffic] = useState(false)
  const [trafficFailed, setTrafficFailed] = useState(false)
  const live = useLiveStatus()
  const { here, fromGps, stops: nearby, note, locating, at, gps } = useNearby()
  // A known position usually comes at once; starting the map there saves loading one area only to leave it.
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), GPS_PATIENCE_MS)
    return () => clearTimeout(timer)
  }, [])
  const mapReady = waited || !locating || at !== null
  const listed = nearby.slice(0, LISTED_STOPS)
  const waitingKey = nearby.map((s) => `${s.id}:${live?.stops[s.id]?.waiting ?? s.waiting}`).join()
  // Every stop on the part of the map in view.
  const [view, setView] = useState<MapView | null>(null)
  const { stops: inView, tooFar, failed: stopsFailed } = useMapStops(view)
  const viewMarkers: MapStop[] = useMemo(() => {
    const waiting = new Map(nearby.map((s) => [s.id, live?.stops[s.id]?.waiting ?? s.waiting]))
    return (inView ?? (view ? [] : nearby)).map((s) => ({
      id: s.id,
      name: waiting.has(s.id) ? `${s.name} · ${waiting.get(s.id)} người đang chờ` : s.name,
      position: s.position,
      size: view !== null && view.zoom < 17 ? ('small' as const) : undefined,
    }))
    // Rebuild markers only when the stops or a waiting count change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, view === null, view !== null && view.zoom < 17, waitingKey])

  // Once the rider's position is known, move the map from the default area to them.
  const nearbyKey = fromGps ? nearby.map((s) => s.id).join() : null
  const [recenter, setRecenter] = useState(0)
  // Once the rider moves the map or opens a stop on it, it stays there until they ask to go back.
  const [roamed, setRoamed] = useState(false)
  /** Where the map was before a stop or bus was opened on it, to go back to on closing. */
  const [returnTo, setReturnTo] = useState<LatLng[] | undefined>(undefined)
  const nearbyFit = useMemo(
    () =>
      nearbyKey || recenter > 0
        ? [
            // The streets around the rider. Small enough for any screen to come in as close as the map allows here, where stops are shown.
            [here[0] - 0.0015, here[1] - 0.0015] as LatLng,
            [here[0] + 0.0015, here[1] + 0.0015] as LatLng,
          ]
        : undefined,
    // Refit only when the stops around the rider change, not on every GPS fix.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nearbyKey, recenter],
  )

  const panel = useRef<HTMLElement>(null)
  const [tab, setTab] = useState<Tab>(start?.tracking ? 'explore' : (start?.tab ?? 'explore'))
  const [destination, setDestination] = useState(start?.destination ?? '')
  /** The place behind `destination`, when it was picked from the suggestions. */
  const [destinationPlace, setDestinationPlace] = useState<Place | null>(null)
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null)
  const [routeDirection, setRouteDirection] = useState(0)
  // The trip option opened in the planner, drawn on the map while that tab is in front.
  const [shownPlan, setShownPlan] = useState<ShownPlan | null>(null)

  // Shape and stops of the selected route, from /api/routes/<number> (both directions).
  const [routeDetail, setRouteDetail] = useState<RouteDetail | null>(null)
  const [routeFailed, setRouteFailed] = useState(false)
  const [routeTry, setRouteTry] = useState(0)
  useEffect(() => {
    if (!selectedRoute) return
    setRouteFailed(false)
    const controller = new AbortController()
    fetch(`/api/routes/${encodeURIComponent(selectedRoute)}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<RouteDetail>) : Promise.reject(new Error(String(res.status)))))
      .then((detail) => setRouteDetail(detail))
      .catch(() => {
        if (!controller.signal.aborted) setRouteFailed(true)
      })
    return () => controller.abort()
  }, [selectedRoute, routeTry])
  const shownRoute = routeDetail && routeDetail.number === selectedRoute ? routeDetail : null

  const [tracking, setTracking] = useState<Tracking | null>(start?.tracking ?? null)
  // The stop opened from the map or a list, shown instead of the tab.
  const [openStop, setOpenStop] = useState<string | null>(start?.tracking ? null : (start?.stopId ?? null))
  const stationKey = listed.map((s) => s.id).join('|')
  const stationIds = useMemo(() => stationKey.split('|'), [stationKey])
  const { stations: listedStations, failed: stationsFailed } = useStationsState(stationIds, { city: true, brief: true })
  // The stop being looked at or tracked, with all of its routes.
  const focusId = tracking?.stationId ?? openStop
  const focusIds = useMemo(() => (focusId ? [focusId] : []), [focusId])
  const { stations: focusedStations, failed: focusFailed } = useStationsState(focusIds, { city: true, all: true })
  // Until the city has answered there are no buses to show: simulated ones would be swapped for real ones a moment later.
  const stations = useSettled(listedStations, stationKey)
  const focused = useSettled(focusedStations, focusId ?? '')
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
  /** The first screen: mostly map, with the search on it and the stops around the rider below. */
  const exploring = tab === 'explore' && !showStop && !tracking

  const shownRouteStops = useMemo(() => {
    const direction = shownRoute?.directions[routeDirection] ?? shownRoute?.directions[0]
    return direction?.stops.map((st): MapStop => ({ id: st.id, name: st.name, position: [st.lat, st.lng], tone: direction.direction === 1 ? 'passenger' : 'driver' })) ?? null
  }, [shownRoute, routeDirection])

  // On foot: to the stop that is open, once asked for, and the walks of the trip shown in the planner.
  const [walkingTo, setWalkingTo] = useState<string | null>(null)
  const walkTarget = focusId !== null && walkingTo === focusId ? ((tracked ?? opened)?.station.position ?? null) : null
  const walk = useWalkTo(walkTarget, at, gps?.accuracy ?? 0, askTheWay)
  const walkRoute = walk?.route
  const walkPairs = useMemo(() => (tab === 'plan' && shownPlan ? planWalks(shownPlan) : null), [tab, shownPlan])
  const walks = useWalkWays(walkPairs, askTheWay)

  // Must not depend on what the map shows, or moving the map would frame the route again.
  const { segments, stops: ownStops, fitTo } = useMemo(() => {
    const onFoot = (positions: LatLng[]): MapSegment => ({ positions, color: '#475569', weight: 5, dashed: true })
    const toStop = walkRoute ? [onFoot(walkRoute.points)] : []
    if (tracked && trackedLine) {
      const marker: MapStop = {
        id: tracked.station.id,
        name: `Trạm ${tracked.station.name}`,
        position: tracked.station.position,
        tone: 'driver',
        highlight: true,
      }
      return {
        segments: [{ positions: trackedLine.points, color: directionColor(trackedLine.line.direction), weight: 6 }, ...toStop],
        stops: [marker],
        fitTo: walkRoute?.points ?? trackingFit,
      }
    }
    if (openedStation) {
      return {
        segments: toStop,
        stops: [{ id: openedStation.id, name: `Trạm ${openedStation.name}`, position: openedStation.position, tone: 'driver' as const, highlight: true }],
        // Two corners about 1 km around the stop.
        fitTo: walkRoute?.points ?? [
          [openedStation.position[0] - 0.006, openedStation.position[1] - 0.006],
          [openedStation.position[0] + 0.006, openedStation.position[1] + 0.006],
        ] as LatLng[],
      }
    }
    if (tab === 'plan' && shownPlan) {
      const { option, result } = shownPlan
      // Along the streets where that way is known, else straight.
      const walk = (i: number, from: LatLng, to: LatLng) => onFoot([from, ...(walks[i]?.points ?? []), to])
      const first = option.legs[0]
      const last = option.legs[option.legs.length - 1]
      const marks: MapStop[] = option.legs.flatMap((leg) => [
        { id: `on-${leg.from.id}`, name: `Lên xe ${leg.route}: ${leg.from.name}`, position: leg.from.position, badge: leg.route },
        { id: `off-${leg.to.id}`, name: `Xuống xe ${leg.route}: ${leg.to.name}`, position: leg.to.position, tone: 'muted' as const },
      ])
      return {
        segments: [
          walk(0, result.from.position, first.from.position),
          ...option.legs.map((leg) => ({ positions: leg.path, color: directionColor(leg.direction), weight: 6 })),
          ...(option.legs[1] ? [walk(1, first.to.position, option.legs[1].from.position)] : []),
          walk(2, last.to.position, result.to.position),
        ],
        stops: [...marks, { id: 'plan-destination', name: result.to.name, position: result.to.position, tone: 'driver' as const, highlight: true }],
        fitTo: [result.from.position, ...option.legs.flatMap((leg) => leg.path), result.to.position],
      }
    }
    if (exploring || !shownRoute || shownRoute.directions.length === 0) return { segments: [] as MapSegment[], stops: null, fitTo: !exploring ? undefined : roamed ? returnTo : nearbyFit }
    const line = (d: RouteDetail['directions'][number]): LatLng[] => d.shape ?? d.stops.map((st) => [st.lat, st.lng])
    // The chosen direction wider and on top of the other.
    const outbound = shownRoute.directions[routeDirection] ?? shownRoute.directions[0]
    const inbound = shownRoute.directions.find((d) => d !== outbound)
    return {
      segments: [
        ...(inbound ? [{ positions: line(inbound), color: directionColor(inbound.direction), weight: 4 }] : []),
        { positions: line(outbound), color: directionColor(outbound.direction), weight: 7 },
      ],
      stops: shownRouteStops,
      fitTo: [...line(outbound), ...(inbound ? line(inbound) : [])],
    }
  }, [shownRoute, routeDirection, shownRouteStops, nearbyFit, returnTo, roamed, exploring, tracked, trackedLine, trackingFit, openedStation, tab, shownPlan, walkRoute, walks])

  // Along a route the dots stay small, and smaller still from far away, so that the line shows between them.
  // With the whole city in view they would touch each other: then only the two ends are marked.
  const showsRoute = ownStops !== null && ownStops === shownRouteStops
  const dots = view === null || view.zoom < 13 ? 'ends' : view.zoom < 15 ? 'tiny' : 'small'
  const stops: MapStop[] = useMemo(() => {
    if (!ownStops) return viewMarkers
    if (!showsRoute) return ownStops
    return ownStops.flatMap((s, i): MapStop[] => {
      if (i === 0 || i === ownStops.length - 1) return [{ ...s, size: 'small' }]
      return dots === 'ends' ? [] : [{ ...s, size: dots }]
    })
  }, [ownStops, viewMarkers, showsRoute, dots])

  /** Keep the place on the map while something opened on it is shown. */
  function leaveMap() {
    setRoamed(true)
    if (!exploring || !view) return
    const lat = (view.south + view.north) / 2
    const lng = (view.west + view.east) / 2
    // The middle of the view, so that framing it comes back to the same zoom.
    const [dLat, dLng] = [(view.north - view.south) * 0.2, (view.east - view.west) * 0.2]
    setReturnTo([[lat - dLat, lng - dLng], [lat + dLat, lng + dLng]])
  }

  function openStopPanel(id: string) {
    setTracking(null)
    leaveMap()
    setOpenStop(id)
    toTop()
  }

  /** The map on phones, and the top of the panel beside it on larger screens. */
  function toTop() {
    window.scrollTo({ top: 0 })
    panel.current?.scrollTo({ top: 0 })
  }

  function openTab(next: Tab) {
    setOpenStop(null)
    setTracking(null)
    setTab(next)
    toTop()
  }

  function plan(value: string, place: Place | null = null) {
    goHome()
    setOpenStop(null)
    setTracking(null)
    setShownPlan(null)
    setDestination(value)
    setDestinationPlace(place)
    setTab('plan')
    toTop()
  }

  function track(stationId: string, lineKey: string) {
    leaveMap()
    setTracking({ stationId, lineKey })
    setTab('explore')
    toTop()
  }

  function dragged() {
    if (!exploring) return
    setReturnTo(undefined)
    setRoamed(true)
  }

  /** Back to the rider's surroundings the next time the first screen is shown. */
  function goHome() {
    setRoamed(false)
    setRecenter((n) => n + 1)
  }

  function pickRoute(route: string) {
    goHome()
    setSelectedRoute(route)
    setRouteDirection(0)
    toTop()
  }

  function selectRoute(route: string) {
    setOpenStop(null)
    setTracking(null)
    pickRoute(route)
    setTab('routes')
  }

  // What is open, for the Back button and for a refresh.
  const query = new URLSearchParams()
  if (tracking) {
    query.set('tram', tracking.stationId)
    query.set('xe', tracking.lineKey)
  } else {
    if (tab !== 'explore') query.set('tab', tab)
    if (tab === 'plan' && destination) query.set('den', destination)
    if (openStop) query.set('tram', openStop)
  }
  const shownAs = query.toString()
  useBack(shownAs || null, () => (tracking ? setTracking(null) : openStop ? setOpenStop(null) : openTab('explore')), shownAs ? `/hanh-khach?${shownAs}` : '/hanh-khach')

  const routesTab = {
    routes,
    selectedRoute,
    onSelectRoute: pickRoute,
    detail: shownRoute,
    failed: routeFailed,
    onRetry: () => setRouteTry((n) => n + 1),
    direction: routeDirection,
    onDirection: setRouteDirection,
    onOpenStop: openStopPanel,
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white lg:h-dvh">
      <PreloadMap />
      <header className="sticky top-0 z-[1100] border-b bg-white/95 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-4 py-3 max-[359px]:gap-1 max-[359px]:px-3">
          <Link href="/" aria-label="SmartBus – trang giới thiệu" className="flex items-center gap-2.5">
            <span className="flex size-11 items-center justify-center rounded-xl bg-passenger text-passenger-foreground">
              <BusFront className="size-5" aria-hidden="true" />
            </span>
            {/* The header holds three controls; on narrow phones the logo alone names the app. */}
            <div className="hidden leading-tight min-[430px]:block">
              <p className="font-extrabold tracking-tight">SmartBus</p>
              <p className="max-w-40 truncate text-xs text-muted-foreground">Xin chào, {name ?? 'hành khách'}</p>
            </div>
          </Link>
          <div className="flex items-center gap-2 max-[359px]:gap-1">
            <Link
              href="/hanh-khach/ma-qr"
              className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl bg-passenger px-3 text-sm font-semibold text-passenger-foreground hover:bg-passenger/90"
            >
              <QrCode className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Mã QR đi xe</span>
              <span className="sr-only sm:hidden">Mã QR đi xe</span>
            </Link>
            <Link
              href={name ? '/hanh-khach/tai-khoan' : '/dang-nhap'}
              aria-label={name ? 'Tài khoản' : 'Đăng nhập'}
              className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold text-muted-foreground hover:text-foreground sm:px-3"
            >
              <UserRound className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">{name ? 'Tài khoản' : 'Đăng nhập'}</span>
            </Link>
            <AccessibilityToggle />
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
        {/* On phones the panel below overlaps the map a little, so the map keeps its own notes clear of it. */}
        <div className={cn('relative shrink-0 lg:h-auto lg:flex-1 [&_.leaflet-bottom]:mb-5 lg:[&_.leaflet-bottom]:mb-0', exploring ? 'h-[60dvh]' : 'h-[38dvh]')}>
          {!mapReady ? <MapLoading /> : <BusMap onViewChange={setView} onDragStart={dragged} zoomPosition="bottomright" center={at ?? here} zoom={16} segments={segments} stops={stops} onStopClick={openStop || tracking || (tab === 'plan' && shownPlan) ? undefined : openStopPanel} buses={fleet} user={fromGps ? here : undefined} fitTo={fitTo} traffic={traffic} onTrafficFailed={setTrafficFailed} />}
          {hasTraffic && mapReady && (
            <button
              type="button"
              aria-pressed={traffic}
              onClick={() => {
                setTrafficFailed(false)
                setTraffic(!traffic)
              }}
              aria-label="Giao thông"
              title="Giao thông"
              className={cn(
                'absolute z-[1001] flex size-11 items-center justify-center rounded-full border shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-passenger focus-visible:ring-offset-2',
                traffic ? 'border-passenger bg-passenger text-passenger-foreground' : 'bg-white text-passenger hover:bg-passenger-soft',
                exploring
                  ? 'bottom-[206px] right-2.5 lg:bottom-[186px] [@media(max-height:500px)]:bottom-12 [@media(max-height:500px)]:right-[114px] [@media(min-height:501px)_and_(max-height:630px)_and_(max-width:1023px)]:bottom-[154px] [@media(min-height:501px)_and_(max-height:630px)_and_(max-width:1023px)]:right-[62px]'
                  : 'right-2.5 top-3',
              )}
            >
              <TrafficCone className="size-5" aria-hidden="true" />
            </button>
          )}
          {traffic && mapReady && (
            <div
              role="status"
              className={cn('pointer-events-none absolute left-3 z-[1000] flex max-w-[calc(100%-5rem)] flex-wrap gap-x-3 gap-y-1 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold shadow-md backdrop-blur', exploring ? 'top-[8.25rem] [@media(max-height:500px)]:top-[4.5rem] [@media(min-height:501px)_and_(max-height:630px)_and_(max-width:1023px)]:max-w-[calc(100%-8rem)]' : 'top-14')}
            >
              {view && view.zoom <= TRAFFIC_MIN_ZOOM
                ? 'Phóng to để xem giao thông'
                : trafficFailed
                  ? 'Chưa tải được giao thông'
                  : TRAFFIC_LEVELS.map(({ level, label }) => (
                      <span key={level} className="flex items-center gap-1.5">
                        <span className={cn('h-1.5 w-5 rounded-full', TRAFFIC_DOT[level])} aria-hidden="true" />
                        {label}
                      </span>
                    ))}
            </div>
          )}
          {exploring && (
            <>
              <div className="absolute inset-x-3 top-3 z-[1001] lg:right-auto lg:w-[26rem]">
                <MapSearch near={here.join(',')} onPlan={plan} />
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRoute(null)
                  goHome()
                }}
                aria-label="Về vị trí của tôi"
                className="absolute bottom-[154px] right-2.5 z-[1001] flex size-11 items-center justify-center rounded-full border bg-white text-passenger shadow-md hover:bg-passenger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-passenger lg:bottom-[134px] [@media(max-height:500px)]:bottom-12 [@media(max-height:500px)]:right-[62px]"
              >
                <LocateFixed className="size-5" aria-hidden="true" />
              </button>
            </>
          )}
          {exploring && (tooFar || stopsFailed) && (
            <p role="status" className="pointer-events-none absolute inset-x-0 bottom-12 z-[1000] mx-auto w-fit rounded-full bg-white px-3 py-1.5 text-xs font-semibold shadow-md lg:bottom-6">
              {tooFar ? 'Phóng to để xem các trạm' : 'Chưa tải được trạm ở khu vực này'}
            </p>
          )}
          {selectedRoute && !exploring && !tracking && !openStop && !(tab === 'plan' && shownPlan) && (
            <div className="pointer-events-none absolute left-3 top-3 z-[1000] max-w-[calc(100%-5rem)] truncate rounded-full bg-white px-3 py-1.5 text-xs font-semibold shadow-md">
              Đang xem tuyến <span className="text-passenger">{selectedRoute}</span>
              {shownRoute && shownRoute.directions.length === 0 && ' · chưa có dữ liệu lộ trình'}
              {shownRoute?.directions[routeDirection] && ` · đi ${shownRoute.directions[routeDirection].headsign}`}
            </div>
          )}
        </div>

        <main ref={panel} className="relative z-[1002] -mt-5 flex-1 overflow-y-auto rounded-t-3xl bg-[color-mix(in_oklab,var(--muted)_40%,white)] px-4 pb-28 pt-5 lg:z-auto lg:mt-0 lg:w-[440px] lg:rounded-none lg:flex-none lg:border-r lg:pb-8">
          {tracking && !tracked && (
            <div role="status" className="mb-5 rounded-2xl border border-dashed p-4 text-center text-sm text-muted-foreground">
              {focusFailed.length > 0 ? 'Chưa tải được chuyến xe này. Đang thử lại…' : 'Đang tải chuyến xe…'}
              <button type="button" onClick={() => setTracking(null)} className="mt-3 h-11 w-full rounded-xl border bg-white font-semibold text-foreground">
                Đóng
              </button>
            </div>
          )}
          {tracking && tracked && now !== null && (
            <div className="mb-5">
              <TrackingPanel
                loaded={tracked}
                lineKey={tracking.lineKey}
                now={now}
                walk={walk}
                onWalk={() => setWalkingTo(walk ? null : tracking.stationId)}
                onStop={() => setTracking(null)}
                onViewRoute={selectRoute}
              />
            </div>
          )}
          {showStop && (
            <StopPanel key={openStop} loaded={opened} failed={focusFailed.length > 0} now={now} walk={walk} onWalk={() => setWalkingTo(walk ? null : openStop)} onClose={() => setOpenStop(null)} onTrack={track} />
          )}
          {!showStop && tab === 'explore' && <ExploreTab failed={stationsFailed} live={live} nearby={listed} note={note} now={now} stations={stations} onTrack={track} onOpenStop={openStopPanel} />}
          {/* Kept while a stop near the destination is open, to come back to the same results. */}
          {tab === 'plan' && (
            <div hidden={showStop}>
              <PlannerTab key={`${destination}.${destinationPlace?.position.join(',')}`} here={here} fromGps={fromGps} live={live} initialDestination={destination} initialPlace={destinationPlace} onShow={setShownPlan} walks={walks} onOpenStop={openStopPanel} />
            </div>
          )}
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
    // A link, so that a tap before the page's code has arrived still opens the tab.
    <a
      href={tab.id === 'explore' ? '/hanh-khach' : `/hanh-khach?tab=${tab.id}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return
        e.preventDefault()
        onClick()
      }}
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
    </a>
  )
}
