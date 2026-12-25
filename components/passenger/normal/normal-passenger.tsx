'use client'

import { useMemo, useState } from 'react'
import { getStation, liveArrivals, liveBuses, TRACKED_ROUTE } from '@/lib/live-arrivals'
import { ROUTE_POINTS } from '@/lib/route-path'
import { useNow } from '@/lib/use-now'
import { BusFront, Compass, Route, Star, type LucideIcon } from 'lucide-react'
import { AccessibilityToggle } from '@/components/accessibility-toggle'
import { BusMap, type MapSegment, type MapStop } from '@/components/map'
import { SwitchRoleButton } from '@/components/switch-role-button'
import { MAP_COLORS, NEARBY_STOPS, ROUTE_08_STOPS, USER_LOCATION } from '@/lib/bus-data'
import { DEFAULT_HELP_MESSAGE } from '@/lib/speech'
import { cn } from '@/lib/utils'
import { ExploreTab } from './explore-tab'
import { PlannerTab } from './planner-tab'
import { RoutesTab } from './routes-tab'
import { TrackingPanel, type Tracking } from './tracking-panel'

type Tab = 'explore' | 'plan' | 'routes' | 'favorites'

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'explore', label: 'Khám phá', icon: Compass },
  { id: 'plan', label: 'Tìm đường', icon: Route },
  { id: 'routes', label: 'Tuyến xe', icon: BusFront },
  { id: 'favorites', label: 'Yêu thích', icon: Star },
]

const ROUTE_LINE: MapSegment[] = [{ positions: ROUTE_POINTS, color: MAP_COLORS.passenger, weight: 6 }]

const NEARBY_MARKERS: MapStop[] = NEARBY_STOPS.map((s) => ({
  id: s.id,
  name: `${s.name} · ${s.waiting} người đang chờ`,
  position: s.position,
}))

export function NormalPassenger() {
  const [tab, setTab] = useState<Tab>('explore')
  const [destination, setDestination] = useState('')
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null)

  const [tracking, setTracking] = useState<Tracking | null>(null)
  // Bus markers need a fast tick to move smoothly; the countdowns alone only need one per second.
  const now = useNow(tracking ? 250 : 1000)

  const trackedStation = tracking ? getStation(tracking.stationId) : null
  const showsLiveBuses = tracking?.route === TRACKED_ROUTE && trackedStation?.pathStop != null

  const fleet = showsLiveBuses && now !== null ? liveBuses(now) : undefined
  const trackedArrival =
    tracking && trackedStation && now !== null
      ? liveArrivals(trackedStation.id, now).find((a) => a.route === tracking.route)
      : undefined
  const trackedTrip = trackedArrival?.tripKey

  // Frame the rider, the stop and the awaited bus once per bus, so the map does not jump while it drives.
  const trackingFit = useMemo(() => {
    if (!trackedStation) return undefined
    const bus = fleet?.find((b) => b.id === trackedArrival?.busId)
    return [USER_LOCATION, trackedStation.position, ...(bus ? [bus.position] : [])]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackedStation, trackedTrip, fleet !== undefined])

  const { segments, stops, fit } = useMemo(() => {
    if (trackedStation) {
      const marker: MapStop = {
        id: trackedStation.id,
        name: `Trạm ${trackedStation.name}`,
        position: trackedStation.position,
        tone: 'driver',
        highlight: true,
      }
      return {
        segments: showsLiveBuses ? ROUTE_LINE : [],
        stops: [marker],
        fit: trackingFit,
      }
    }
    if (selectedRoute !== TRACKED_ROUTE) return { segments: [] as MapSegment[], stops: NEARBY_MARKERS, fit: undefined }
    return {
      segments: ROUTE_LINE,
      stops: ROUTE_08_STOPS.map((s) => ({ id: s.id, name: s.name, position: s.position })),
      fit: ROUTE_POINTS,
    }
  }, [selectedRoute, trackedStation, showsLiveBuses, trackingFit])

  function track(stationId: string, route: string) {
    setTracking({ stationId, route })
    setTab('explore')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function plan(value: string) {
    setDestination(value)
    setTab('plan')
  }

  function selectRoute(route: string) {
    setTracking(null)
    setSelectedRoute(route)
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
        <div className="relative h-[38dvh] shrink-0 lg:h-auto lg:flex-1">
          <BusMap
            center={USER_LOCATION}
            zoom={16}
            segments={segments}
            stops={stops}
            buses={fleet}
            fit={fit}
            user={USER_LOCATION}
          />
          {selectedRoute && !tracking && (
            <div className="pointer-events-none absolute left-14 top-3 z-[1000] rounded-full bg-white px-3 py-1.5 text-xs font-semibold shadow-md">
              Đang xem tuyến <span className="text-passenger">{selectedRoute}</span>
              {selectedRoute !== '08' && ' · bản đồ tuyến đang cập nhật'}
            </div>
          )}
        </div>

        <main className="flex-1 overflow-y-auto bg-muted/40 px-4 pb-28 pt-5 lg:w-[440px] lg:flex-none lg:border-r lg:pb-8">
          {tracking && now !== null && (
            <div className="mb-5">
              <TrackingPanel tracking={tracking} now={now} onStop={() => setTracking(null)} onViewRoute={selectRoute} />
            </div>
          )}
          {tab === 'explore' && <ExploreTab now={now} onPlan={plan} onTrack={track} />}
          {tab === 'plan' && <PlannerTab key={destination} initialDestination={destination} />}
          {tab === 'routes' && <RoutesTab selectedRoute={selectedRoute} onSelectRoute={setSelectedRoute} />}
          {tab === 'favorites' && (
            <div className="flex flex-col gap-3">
              <h2 className="text-lg font-bold">Tuyến yêu thích</h2>
              <RoutesTab selectedRoute={selectedRoute} onSelectRoute={setSelectedRoute} onlyFavorites />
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
