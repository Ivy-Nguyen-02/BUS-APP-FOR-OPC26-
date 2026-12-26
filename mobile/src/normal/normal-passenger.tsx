import { useEffect, useMemo, useRef, useState } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { BusFront, Compass, QrCode, Route, Star, TrafficCone, UserRound, type LucideIcon } from 'lucide-react-native'
import type { BoardingPassAnswer } from '@/lib/boarding-pass'
import { directionColor, MAP_COLORS, type BusRoute, type LatLng } from '@/lib/bus-data'
import { lineArrivals, liveBuses } from '@/lib/live-arrivals'
import { TRAFFIC_LEVELS } from '@/lib/traffic'
import { useWalkTo, useWalkWays } from '@/lib/use-walk-route'
import { planWalks } from '@/lib/walk-steps'
import { AccessibilityToggle } from '~/components/a11y-toggle'
import { AccountScreen } from '~/components/account-screen'
import { BoardingPassDialog } from '~/components/boarding-pass-dialog'
import { BusMap, type MapSegment, type MapStop } from '~/components/bus-map'
import { T } from '~/components/ui'
import { fetchPass } from '~/lib/boarding-pass'
import { useApi, useBack, useKeyboardOpen, useLiveStatus, useNearStops, useNow, useStations } from '~/lib/hooks'
import { useRiderLocation } from '~/lib/location'
import { C, R, shadowMd } from '~/lib/theme'
import { ExploreTab } from './explore-tab'
import { PlannerTab, type ShownPlan } from './planner-tab'
import { RoutesTab } from './routes-tab'
import { TrackingPanel, type Tracking } from './tracking-panel'
import { askTheWay } from './walk-panel'

type Tab = 'explore' | 'plan' | 'routes' | 'favorites'

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'explore', label: 'Khám phá', icon: Compass },
  { id: 'plan', label: 'Tìm đường', icon: Route },
  { id: 'routes', label: 'Tuyến xe', icon: BusFront },
  { id: 'favorites', label: 'Yêu thích', icon: Star },
]

type RouteDetail = BusRoute & {
  directions: { direction: number; headsign: string; shape: LatLng[] | null; stops: { id: string; name: string; lat: number; lng: number }[] }[]
}

export function NormalPassenger({ onEditServer }: { onEditServer: () => void }) {
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardOpen()
  const location = useRiderLocation()
  const live = useLiveStatus()
  const near = useNearStops()
  const scroll = useRef<ScrollViewInstance>(null)
  const hasTraffic = useApi<{ available: boolean }>('/api/traffic').data?.available ?? false
  const [traffic, setTraffic] = useState(false)
  const [tooFar, setTooFar] = useState(false)

  const [tab, setTab] = useState<Tab>('explore')
  /** A search handed to the planner; the number makes asking for the same place again a new search. */
  const [asked, setAsked] = useState({ text: '', n: 0 })
  const [shownPlan, setShownPlan] = useState<ShownPlan | null>(null)
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null)
  const [tracking, setTracking] = useState<Tracking | null>(null)
  const [accountOpen, setAccountOpen] = useState(false)
  /** Counts visits to the account page, after which the rider may be someone else. */
  const [accountVersion, setAccountVersion] = useState(0)
  const [pass, setPass] = useState<BoardingPassAnswer | null>(null)
  const [passOpen, setPassOpen] = useState(false)
  useEffect(() => {
    let over = false
    fetchPass().then(
      (next) => !over && setPass(next),
      () => {},
    )
    return () => {
      over = true
    }
  }, [accountVersion])
  const routeDetail = useApi<RouteDetail>(selectedRoute && `/api/routes/${encodeURIComponent(selectedRoute)}`).data

  // The stop being followed stays loaded even when the rider walks closer to other stops.
  const stationKey = [...new Set([...(tracking ? [tracking.stationId] : []), ...(near.data ?? []).map((s) => s.id)])].join('|')
  const stationIds = useMemo(() => (stationKey ? stationKey.split('|') : []), [stationKey])
  const { stations, failed: stationsFailed, retry: retryStations } = useStations(stationIds, { city: true })

  // Bus markers need a faster tick to move smoothly; countdowns only need one per second.
  const now = useNow(tracking ? 500 : 1000)
  const tracked = tracking ? stations[tracking.stationId] : undefined
  const line = tracked?.lines.find((p) => p.key === tracking?.lineKey)
  const fleet = line ? liveBuses(line, now) : undefined
  const awaited = tracked && line ? lineArrivals(line, tracked.station.id, now)[0] : undefined

  // Frame the rider, the stop and the awaited bus once per bus, so the map does not jump while it drives.
  const trackingFit = useMemo(() => {
    if (!tracked) return undefined
    const bus = fleet?.find((b) => b.id === awaited?.busId)
    return [location.position, tracked.station.position, ...(bus ? [bus.position] : [])]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracked, awaited?.tripKey])

  // On foot: to the stop that is open, once asked for, and the walks of the trip shown in the planner.
  const [walkingTo, setWalkingTo] = useState<string | null>(null)
  const walkTarget = tracking && walkingTo === tracking.stationId ? (tracked?.station.position ?? null) : null
  const walk = useWalkTo(walkTarget, location.source === 'gps' ? location.position : null, 20, askTheWay)
  const walkRoute = walk?.route
  const walkPairs = useMemo(() => (tab === 'plan' && shownPlan ? planWalks(shownPlan) : null), [tab, shownPlan])
  const walks = useWalkWays(walkPairs, askTheWay)

  const { segments, stops, fitTo } = useMemo((): { segments: MapSegment[]; stops: MapStop[]; fitTo?: LatLng[] } => {
    const onFoot = (positions: LatLng[]): MapSegment => ({ positions, color: C.slate600, width: 5, dashed: true })
    if (tracked && line) {
      return {
        segments: [{ positions: line.points, color: directionColor(line.line.direction) }, ...(walkRoute ? [onFoot(walkRoute.points)] : [])],
        stops: [{ id: tracked.station.id, name: `Trạm ${tracked.station.name}`, position: tracked.station.position, tone: 'driver', highlight: true }],
        fitTo: walkRoute?.points ?? trackingFit,
      }
    }
    if (tab === 'plan' && shownPlan) {
      const { option, result } = shownPlan
      // Along the streets where that way is known, else straight.
      const walk = (i: number, from: LatLng, to: LatLng) => onFoot([from, ...(walks[i]?.points ?? []), to])
      const first = option.legs[0]
      const last = option.legs[option.legs.length - 1]
      return {
        segments: [
          walk(0, result.from.position, first.from.position),
          ...option.legs.map((leg) => ({ positions: leg.path, color: directionColor(leg.direction) })),
          ...(option.legs[1] ? [walk(1, first.to.position, option.legs[1].from.position)] : []),
          walk(2, last.to.position, result.to.position),
        ],
        stops: [
          ...option.legs.flatMap((leg): MapStop[] => [
            { id: `on-${leg.from.id}`, name: `Lên xe ${leg.route}: ${leg.from.name}`, position: leg.from.position, badge: leg.route },
            { id: `off-${leg.to.id}`, name: `Xuống xe ${leg.route}: ${leg.to.name}`, position: leg.to.position, tone: 'muted' },
          ]),
          { id: 'plan-destination', name: result.to.name, position: result.to.position, tone: 'driver', highlight: true },
        ],
        fitTo: [result.from.position, ...option.legs.flatMap((leg) => leg.path), result.to.position],
      }
    }
    if ((tab === 'routes' || tab === 'favorites') && routeDetail?.directions.length) {
      const path = (d: RouteDetail['directions'][number]): LatLng[] => d.shape ?? d.stops.map((s) => [s.lat, s.lng])
      // Lượt đi wider and on top of lượt về.
      const [outbound, inbound] = routeDetail.directions
      return {
        segments: [...(inbound ? [{ positions: path(inbound), color: directionColor(inbound.direction), width: 4 }] : []), { positions: path(outbound), color: directionColor(outbound.direction), width: 7 }],
        stops: outbound.stops.map((s) => ({ id: s.id, name: s.name, position: [s.lat, s.lng], tone: outbound.direction === 1 ? 'passenger' : 'driver' })),
        fitTo: [...path(outbound), ...(inbound ? path(inbound) : [])],
      }
    }
    return { segments: [], stops: (near.data ?? []).map((s) => ({ id: s.id, name: s.name, position: s.position })) }
  }, [tracked, line, trackingFit, tab, shownPlan, routeDetail, near.data, walkRoute, walks])

  function open(next: Tab) {
    setTab(next)
    scroll.current?.scrollTo({ y: 0, animated: false })
  }

  function plan(text: string) {
    setTracking(null)
    setShownPlan(null)
    setAsked((previous) => ({ text, n: previous.n + 1 }))
    open('plan')
  }

  // Back closes what is open before it leaves the app.
  useBack(tracking !== null || tab !== 'explore', () => (tracking ? setTracking(null) : open('explore')))

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: C.white }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderColor: C.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
          <View style={{ width: 36, height: 36, borderRadius: R.lg, backgroundColor: C.passenger, alignItems: 'center', justifyContent: 'center' }}>
            <BusFront size={20} color={C.white} />
          </View>
          <View style={{ flexShrink: 1 }}>
            <T weight={800} numberOfLines={1} adjustsFontSizeToFit>
              SmartBus
            </T>
            <T size={12} color={C.mutedForeground} numberOfLines={1}>
              Xin chào{pass?.status === 'ready' ? `, ${pass.pass.fullName}` : ''}
            </T>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <HeaderButton icon={QrCode} label="Mã QR đi xe" filled onPress={() => (pass?.status === 'ready' ? setPassOpen(true) : setAccountOpen(true))} />
          <HeaderButton icon={UserRound} label={pass && pass.status !== 'signed-out' ? 'Tài khoản' : 'Đăng nhập'} onPress={() => setAccountOpen(true)} />
          <AccessibilityToggle />
        </View>
      </View>

      {/* While typing, the map gives its room to the suggestions. */}
      <View style={{ height: keyboard ? 0 : '36%', overflow: 'hidden' }}>
        <BusMap user={location.position} segments={segments} stops={stops} buses={fleet} fitTo={fitTo} traffic={traffic} onTrafficTooFar={setTooFar} />
        {hasTraffic && (
          <Pressable
            onPress={() => setTraffic(!traffic)}
            accessibilityRole="switch"
            accessibilityState={{ checked: traffic }}
            accessibilityLabel="Giao thông trên bản đồ"
            style={[{ position: 'absolute', top: 12, right: 12, width: 48, height: 48, borderRadius: R.full, borderWidth: 1, borderColor: traffic ? C.passenger : C.border, backgroundColor: traffic ? C.passenger : C.white, alignItems: 'center', justifyContent: 'center' }, shadowMd]}
          >
            <TrafficCone size={20} color={traffic ? C.white : C.passenger} />
          </Pressable>
        )}
        {traffic && (
          <View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            style={[{ position: 'absolute', top: 12, left: 12, maxWidth: '75%', flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, borderRadius: R.lg, backgroundColor: C.white, paddingHorizontal: 12, paddingVertical: 8 }, shadowMd]}
          >
            {tooFar && (
              <T size={12} weight={600}>
                Phóng to để xem giao thông
              </T>
            )}
            {!tooFar && TRAFFIC_LEVELS.map(({ level, label }) => (
              <View key={level} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 20, height: 6, borderRadius: R.full, backgroundColor: MAP_COLORS[level] }} />
                <T size={12} weight={600}>
                  {label}
                </T>
              </View>
            ))}
          </View>
        )}
      </View>

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.muted }}>
        <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, paddingBottom: 28, gap: 20 }} keyboardShouldPersistTaps="handled">
          {tracking && tracked && (
            <TrackingPanel
              key={`${tracking.stationId}.${tracking.lineKey}`}
              loaded={tracked}
              lineKey={tracking.lineKey}
              now={now}
              walk={walk}
              onWalk={() => setWalkingTo(walk ? null : tracking.stationId)}
              onStop={() => setTracking(null)}
              onAccount={() => setAccountOpen(true)}
              accountVersion={accountVersion}
              onViewRoute={(route) => {
                setTracking(null)
                setSelectedRoute(route)
                open('routes')
              }}
            />
          )}
          {tab === 'explore' && (
            <ExploreTab
              live={live}
              now={now}
              near={near}
              stations={stations}
              stationsFailed={stationsFailed}
              onRetryStations={retryStations}
              onPlan={plan}
              onTrack={(next) => {
                setTracking(next)
                scroll.current?.scrollTo({ y: 0, animated: true })
              }}
              onEditServer={onEditServer}
            />
          )}
          {tab === 'plan' && <PlannerTab key={asked.n} initialDestination={asked.text} onShow={setShownPlan} walks={walks} />}
          {(tab === 'routes' || tab === 'favorites') && <RoutesTab key={tab} selectedRoute={selectedRoute} onSelectRoute={setSelectedRoute} onlyFavorites={tab === 'favorites'} />}
        </ScrollView>
      </KeyboardAvoidingView>

      {passOpen && pass?.status === 'ready' && <BoardingPassDialog pass={pass.pass} onClose={() => setPassOpen(false)} />}
      {accountOpen && (
        <AccountScreen
          onClose={() => {
            setAccountOpen(false)
            setAccountVersion((n) => n + 1)
          }}
        />
      )}

      {!keyboard && (
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingBottom: insets.bottom }}>
          {TABS.map((t) => {
            const active = tab === t.id
            const color = active ? C.passenger : C.mutedForeground
            return (
              <Pressable
                key={t.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t.label}
                onPress={() => {
                  setTracking(null)
                  open(t.id)
                }}
                style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 8 }}
              >
                <t.icon size={20} color={color} fill={active && t.id === 'favorites' ? color : 'none'} />
                <T size={12} weight={500} color={color} maxFontSizeMultiplier={1.3} numberOfLines={1}>
                  {t.label}
                </T>
              </Pressable>
            )
          })}
        </View>
      )}
    </SafeAreaView>
  )
}

function HeaderButton({ icon: Icon, label, filled, onPress }: { icon: LucideIcon; label: string; filled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ width: 48, height: 48, borderRadius: R.xl, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: filled ? C.passenger : C.border, backgroundColor: filled ? C.passenger : C.white }}
    >
      <Icon size={20} color={filled ? C.white : C.mutedForeground} />
    </Pressable>
  )
}
