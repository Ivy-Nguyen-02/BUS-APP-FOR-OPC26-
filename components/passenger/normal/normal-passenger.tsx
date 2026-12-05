'use client'

import { useMemo, useState } from 'react'
import { BusFront, Compass, Loader2, Route, Star, type LucideIcon } from 'lucide-react'
import { AccessibilityToggle } from '@/components/accessibility-toggle'
import { BusMap, type MapSegment, type MapStop } from '@/components/map'
import { SwitchRoleButton } from '@/components/switch-role-button'
import { MAP_COLORS, type LatLng } from '@/lib/bus-data'
import { simulatedWaiting, useCrowdClock } from '@/lib/crowd-sim'
import { nearestStops, pathBetween, type Place, type RouteNetwork, type TripEndpoint, type TripOption } from '@/lib/hcmc-routes'
import { DEFAULT_HELP_MESSAGE } from '@/lib/speech'
import { useGeolocation } from '@/lib/use-geolocation'
import { useRouteNetwork } from '@/lib/use-route-network'
import { cn } from '@/lib/utils'
import { ExploreTab } from './explore-tab'
import { PlannerTab } from './planner-tab'
import { RoutesTab, type RouteSelection } from './routes-tab'

type Tab = 'explore' | 'plan' | 'routes' | 'favorites'

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'explore', label: 'Khám phá', icon: Compass },
  { id: 'plan', label: 'Tìm đường', icon: Route },
  { id: 'routes', label: 'Tuyến xe', icon: BusFront },
  { id: 'favorites', label: 'Yêu thích', icon: Star },
]

/** Shown when there is no GPS fix: ĐH Bách khoa, served by routes 8 and 50. */
const FALLBACK_HERE: LatLng = [10.7712, 106.6589]
const LEG_COLORS = [MAP_COLORS.passenger, MAP_COLORS.driver]

type TripView = { trip: TripOption; origin: TripEndpoint; dest: TripEndpoint }

type MapView = { segments: MapSegment[]; stops: MapStop[]; fit: LatLng[]; fitKey: string; label?: string }

function buildMapView(
  network: RouteNetwork | null,
  tab: Tab,
  here: LatLng,
  route: RouteSelection | null,
  tripView: TripView | null,
  crowdNow: number | null,
): MapView {
  if (!network) return { segments: [], stops: [], fit: [here], fitKey: 'loading' }

  if ((tab === 'routes' || tab === 'favorites') && route) {
    const r = network.routes.find((x) => x.ref === route.ref)
    const dir = r?.directions[route.direction]
    if (r && dir) {
      return {
        segments: [{ positions: dir.path, color: MAP_COLORS.passenger, weight: 6 }],
        stops: dir.stops.map((s, i) => ({
          id: `${s.osmId}-${i}`,
          name: s.name,
          position: s.position,
          tone: 'passenger',
          highlight: i === 0 || i === dir.stops.length - 1,
        })),
        fit: dir.path,
        fitKey: `route-${dir.key}`,
        label: `Tuyến ${r.display} · đi ${dir.to}`,
      }
    }
  }

  if (tab === 'plan' && tripView) {
    const { trip, origin, dest } = tripView
    const segments = trip.legs.map((leg, i) => ({
      positions: pathBetween(leg.direction, leg.fromIndex, leg.toIndex),
      color: LEG_COLORS[i % LEG_COLORS.length],
      weight: 7,
    }))
    const stops: MapStop[] = trip.legs.flatMap((leg, i) => {
      const a = leg.direction.stops[leg.fromIndex]
      const b = leg.direction.stops[leg.toIndex]
      return [
        { id: `board-${i}`, name: `Lên xe ${leg.route.display}: ${a.name}`, position: a.position, badge: leg.route.display, tone: 'passenger' as const, highlight: true },
        { id: `alight-${i}`, name: `Xuống xe: ${b.name}`, position: b.position, tone: 'muted' as const },
      ]
    })
    return {
      segments,
      stops,
      fit: [origin.point, dest.point, ...segments.flatMap((s) => s.positions)],
      fitKey: `trip-${trip.id}`,
      label: `Lộ trình ${trip.legs.map((l) => l.route.display).join(' → ')}`,
    }
  }

  const nearby = nearestStops(network, here, 8)
  return {
    segments: [],
    stops: nearby.map(({ stop }) => {
      const waiting = crowdNow === null ? null : simulatedWaiting(stop.osmId, crowdNow)
      const routes = [...new Set(stop.services.map((s) => s.direction.routeRef.padStart(2, '0')))].join(', ')
      return {
        id: String(stop.osmId),
        name: `${stop.name} · tuyến ${routes}${waiting === null ? '' : ` · ${waiting} người đang chờ`}`,
        position: stop.position,
        badge: waiting === null ? undefined : String(waiting),
        tone: 'passenger' as const,
      }
    }),
    fit: [here, ...nearby.slice(0, 3).map((n) => n.stop.position)],
    fitKey: `nearby-${here[0].toFixed(3)},${here[1].toFixed(3)}`,
  }
}

export function NormalPassenger() {
  const [tab, setTab] = useState<Tab>('explore')
  const [route, setRoute] = useState<RouteSelection | null>(null)
  const [planTarget, setPlanTarget] = useState<{ place: Place | null; nonce: number }>({ place: null, nonce: 0 })
  const [tripView, setTripView] = useState<TripView | null>(null)

  const gps = useGeolocation()
  const crowdNow = useCrowdClock()
  const { network, error } = useRouteNetwork()
  const hereIsGps = gps.status === 'active' && gps.fix !== null
  const here = gps.fix?.position ?? FALLBACK_HERE

  const view = useMemo(
    () => buildMapView(network, tab, here, route, tripView, crowdNow),
    // `here` only matters to ~100 m for the nearby view; avoid recomputing on every GPS jitter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [network, tab, route, tripView, crowdNow, here[0].toFixed(3), here[1].toFixed(3)],
  )

  function plan(place: Place | null) {
    setPlanTarget((p) => ({ place, nonce: p.nonce + 1 }))
    setTripView(null)
    setTab('plan')
  }

  function selectRoute(selection: RouteSelection) {
    setRoute(selection)
    setTab('routes')
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white lg:h-dvh">
      <header className="sticky top-0 z-[1100] border-b bg-white/95 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-passenger text-passenger-foreground">
              <BusFront className="size-5" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <p className="font-extrabold tracking-tight">SmartBus</p>
              <p className="text-xs text-muted-foreground">Xin chào, hành khách</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <AccessibilityToggle onEnabledMessage={`Đã bật chế độ hỗ trợ khiếm thị. ${DEFAULT_HELP_MESSAGE}`} />
            <SwitchRoleButton tone="passenger" className="hidden sm:inline-flex" />
            <SwitchRoleButton tone="passenger" className="px-3 sm:hidden [&>span]:sr-only" />
          </div>
        </div>
        <nav aria-label="Mục chính" className="hidden border-t px-4 lg:block">
          <ul className="flex gap-1">
            {TABS.map((t) => (
              <li key={t.id}>
                <TabButton tab={t} active={tab === t.id} onClick={() => setTab(t.id)} layout="top" />
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row-reverse">
        <div className="relative h-[38vh] shrink-0 lg:h-auto lg:flex-1">
          <BusMap
            center={here}
            zoom={15}
            segments={view.segments}
            stops={view.stops}
            user={hereIsGps ? here : undefined}
            fitBounds={view.fit}
            fitKey={view.fitKey}
          />
          {view.label && (
            <div className="pointer-events-none absolute left-3 top-3 z-[1000] rounded-full bg-white px-3 py-1.5 text-xs font-semibold shadow-md">
              {view.label}
            </div>
          )}
        </div>

        <main className="flex-1 overflow-y-auto bg-muted/40 px-4 pb-28 pt-5 lg:w-[440px] lg:flex-none lg:border-r lg:pb-8">
          {!network ? (
            <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground" role="status">
              {error ? (
                'Không tải được dữ liệu tuyến. Hãy tải lại trang.'
              ) : (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Đang tải dữ liệu tuyến…
                </>
              )}
            </p>
          ) : (
            <>
              {tab === 'explore' && (
                <ExploreTab network={network} here={here} gpsStatus={gps.status} onPlan={plan} onSelectRoute={selectRoute} />
              )}
              {tab === 'plan' && (
                <PlannerTab
                  key={planTarget.nonce}
                  network={network}
                  here={here}
                  hereIsGps={hereIsGps}
                  initialDestination={planTarget.place ? { kind: 'place', place: planTarget.place } : null}
                  selectedTripId={tripView?.trip.id ?? null}
                  onSelectTrip={(trip, origin, dest) => setTripView(trip && origin && dest ? { trip, origin, dest } : null)}
                />
              )}
              {tab === 'routes' && <RoutesTab network={network} selected={route} onSelect={setRoute} />}
              {tab === 'favorites' && (
                <div className="flex flex-col gap-3">
                  <h2 className="text-lg font-bold">Tuyến yêu thích</h2>
                  <RoutesTab network={network} selected={route} onSelect={setRoute} onlyFavorites />
                </div>
              )}
            </>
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
              <TabButton tab={t} active={tab === t.id} onClick={() => setTab(t.id)} layout="bottom" />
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
        layout === 'bottom' ? 'w-full flex-col gap-1 py-2.5 text-xs' : 'gap-2 border-b-2 px-4 py-3 text-sm',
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
