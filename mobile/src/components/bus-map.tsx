import { useEffect, useMemo, useRef, useState } from 'react'
import { AppState, View } from 'react-native'
import { Camera, GeoJSONSource, Layer, Map as MapView, Marker, VectorSource, type CameraRef, type LngLatBounds, type StyleSpecification } from '@maplibre/maplibre-react-native'
import type { ExpressionSpecification } from '@maplibre/maplibre-gl-style-spec'
import { BusFront } from 'lucide-react-native'
import { MAP_COLORS, type LatLng } from '@/lib/bus-data'
import type { LiveBus } from '@/lib/live-arrivals'
import { BUSY_BELOW, JAM_BELOW, TRAFFIC_LAYER, TRAFFIC_MAX_ZOOM, TRAFFIC_MIN_ZOOM, TRAFFIC_REFRESH_MS, trafficTiles } from '@/lib/traffic'
import { getServerUrl } from '~/lib/api'
import { C, R, shadowMd } from '~/lib/theme'
import { T } from './ui'

export type MapSegment = { positions: LatLng[]; color: string; width?: number; opacity?: number; /** Dotted, for the parts on foot. */ dashed?: boolean }
export type MapStop = { id: string; name: string; position: LatLng; /** Route number, for a stop that matters on the trip shown. */ badge?: string; tone?: 'passenger' | 'driver' | 'muted'; highlight?: boolean }

type Props = {
  user: LatLng
  segments: MapSegment[]
  stops: MapStop[]
  buses?: LiveBus[]
  /** Zooms to these points when a different array is passed. */
  fitTo?: LatLng[]
  /** Lay the live traffic over the map. */
  traffic?: boolean
  /** Whether the map shows too large an area for the traffic, each time that changes. */
  onTrafficTooFar?: (tooFar: boolean) => void
}

/** The same OpenStreetMap France tiles as the web map: no key needed. */
const STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png`),
      tileSize: 256,
      maxzoom: 20,
      attribution: '© OpenStreetMap · tiles OSM France',
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': C.muted } },
    { id: 'osm', type: 'raster', source: 'osm' },
  ],
}

const TONE = { passenger: C.passenger, driver: C.driver, muted: C.mutedForeground } as const
const PADDING = { top: 40, right: 40, bottom: 40, left: 40 }
const lngLat = ([lat, lng]: LatLng): [number, number] => [lng, lat]

function boundsOf(points: LatLng[]): LngLatBounds {
  const lats = points.map((p) => p[0])
  const lngs = points.map((p) => p[1])
  // At least a few streets wide, so two close points do not zoom in to a single house.
  const pad = 0.0015
  return [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad]
}

/** A closed road counts as standing still. */
const SPEED: ExpressionSpecification = ['case', ['==', ['get', 'road_closure'], true], 0, ['coalesce', ['get', 'relative_speed'], 1]]
const MAIN_ROAD: ExpressionSpecification = ['in', ['get', 'road_category'], ['literal', ['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link']]]
const roadWidth = (more: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], TRAFFIC_MAX_ZOOM, ['case', MAIN_ROAD, 3 + more, 2 + more], 18, ['case', MAIN_ROAD, 7 + more, 6 + more]]
/** The two directions of a road lie on the same line: each is moved to the right of the way it runs. */
const ROAD_OFFSET: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], TRAFFIC_MAX_ZOOM, ['case', ['==', ['get', 'part_of_two_way_road'], true], 2, 0], 18, ['case', ['==', ['get', 'part_of_two_way_road'], true], 4, 0]]

/** The worst traffic on top where roads meet. */
const WORST_LAST: ExpressionSpecification = ['-', 1, SPEED]

/** Live traffic, under the routes and stops, and behind them while a route is shown. Asks again every few minutes while the app is open. */
function TrafficLayer({ faint }: { faint: boolean }) {
  const [tiles, setTiles] = useState(() => trafficTiles(Date.now()))
  useEffect(() => {
    const refresh = () => {
      if (AppState.currentState !== 'background') setTiles(trafficTiles(Date.now()))
    }
    const timer = setInterval(refresh, TRAFFIC_REFRESH_MS)
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && refresh())
    return () => {
      clearInterval(timer)
      subscription.remove()
    }
  }, [])
  const line = {
    type: 'line',
    'source-layer': TRAFFIC_LAYER,
    beforeId: 'lines-edge',
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': WORST_LAST },
  } as const
  const opacity = faint ? 0.45 : 1
  return (
    // MapLibre does not change the address of a source it has, so each refresh is a new one.
    <VectorSource key={tiles} id={`traffic-${tiles}`} tiles={[getServerUrl() + tiles]} minzoom={TRAFFIC_MIN_ZOOM} maxzoom={TRAFFIC_MAX_ZOOM} attribution="© TomTom">
      <Layer id={`traffic-edge-${tiles}`} {...line} paint={{ 'line-color': C.white, 'line-width': roadWidth(2), 'line-offset': ROAD_OFFSET, 'line-opacity': opacity }} />
      <Layer
        id={`traffic-flow-${tiles}`}
        {...line}
        paint={{ 'line-color': ['step', SPEED, MAP_COLORS.jam, JAM_BELOW, MAP_COLORS.busy, BUSY_BELOW, MAP_COLORS.free], 'line-width': roadWidth(0), 'line-offset': ROAD_OFFSET, 'line-opacity': opacity }}
      />
    </VectorSource>
  )
}

/** Pictures only: everything on the map is also in the lists below it, so a screen reader skips it. */
export function BusMap({ user, segments, stops, buses = [], fitTo, traffic = false, onTrafficTooFar }: Props) {
  const camera = useRef<CameraRef>(null)
  const [ready, setReady] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => {
    if (!ready) return
    if (fitTo && fitTo.length >= 2) camera.current?.fitBounds(boundsOf(fitTo), { padding: PADDING, duration: 800 })
    else camera.current?.easeTo({ center: lngLat(user), zoom: 15, duration: 600 })
  }, [ready, fitTo, user])

  const lines = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: segments
        .filter((s) => s.positions.length >= 2)
        .map((s) => ({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: s.positions.map(lngLat) },
          properties: { color: s.color, width: s.width ?? 6, opacity: s.opacity ?? 0.95, dashed: s.dashed ?? false },
        })),
    }),
    [segments],
  )
  // A route has up to a hundred stops: dots drawn by the map itself. Only the few that matter are views.
  const dots = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: stops
        .filter((s) => !s.badge && !s.highlight)
        .map((s) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: lngLat(s.position) }, properties: { name: s.name, color: TONE[s.tone ?? 'passenger'] } })),
    }),
    [stops],
  )
  const marks = stops.filter((s) => s.badge || s.highlight)
  const name = picked && stops.some((s) => s.name === picked) ? picked : null

  return (
    <View style={{ flex: 1 }} importantForAccessibility="no-hide-descendants">
      <MapView style={{ flex: 1 }} mapStyle={STYLE} logo={false} touchRotate={false} touchPitch={false} compass={false} onDidFinishLoadingMap={() => setReady(true)} onPress={() => setPicked(null)} onRegionDidChange={(event) => onTrafficTooFar?.(event.nativeEvent.zoom < TRAFFIC_MIN_ZOOM)}>
        <Camera ref={camera} initialViewState={{ center: lngLat(user), zoom: 15 }} maxZoom={19} />
        <GeoJSONSource id="lines" data={lines}>
          {/* A white edge keeps the lines apart from the streets. */}
          <Layer
            id="lines-edge"
            type="line"
            filter={['!=', ['get', 'dashed'], true]}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': '#ffffff', 'line-width': ['+', ['get', 'width'], 5], 'line-opacity': ['get', 'opacity'] }}
          />
          <Layer
            id="lines-ride"
            type="line"
            filter={['!=', ['get', 'dashed'], true]}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-opacity': ['get', 'opacity'] }}
          />
          <Layer
            id="lines-walk"
            type="line"
            filter={['==', ['get', 'dashed'], true]}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-dasharray': [0.1, 2] }}
          />
        </GeoJSONSource>
        {traffic && ready && <TrafficLayer faint={segments.length > 0} />}
        <GeoJSONSource
          id="stops"
          data={dots}
          hitbox={{ top: 16, right: 16, bottom: 16, left: 16 }}
          onPress={(event) => {
            event.stopPropagation()
            const hit = event.nativeEvent.features[0]?.properties?.name
            if (typeof hit === 'string') setPicked(hit)
          }}
        >
          <Layer id="stops-dot" type="circle" paint={{ 'circle-radius': 7, 'circle-color': C.white, 'circle-stroke-width': 4, 'circle-stroke-color': ['get', 'color'] }} />
        </GeoJSONSource>
        {marks.map((s) => (
          <Marker key={s.id} id={s.id} lngLat={lngLat(s.position)} onPress={() => setPicked(s.name)}>
            <View style={[{ minWidth: 28, height: 28, borderRadius: R.full, paddingHorizontal: 6, borderWidth: s.highlight ? 4 : 2, borderColor: s.highlight ? C.amber400 : C.white, backgroundColor: TONE[s.tone ?? 'passenger'], alignItems: 'center', justifyContent: 'center' }, shadowMd]}>
              {s.badge ? (
                <T size={11} weight={700} color={C.white} allowFontScaling={false}>
                  {s.badge}
                </T>
              ) : (
                <View style={{ width: 8, height: 8, borderRadius: R.full, backgroundColor: C.white }} />
              )}
            </View>
          </Marker>
        ))}
        <Marker id="rider" lngLat={lngLat(user)}>
          <View style={[{ width: 20, height: 20, borderRadius: R.full, borderWidth: 3, borderColor: C.white, backgroundColor: C.sky600 }, shadowMd]} />
        </Marker>
        {buses.map((b) => (
          <Marker key={b.id} id={b.id} lngLat={lngLat(b.position)}>
            <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: R.full, borderWidth: 3, borderColor: C.white, backgroundColor: C.driver, paddingVertical: 3, paddingLeft: 6, paddingRight: 9 }, shadowMd]}>
              <BusFront size={15} color={C.white} />
              <T size={12} weight={700} color={C.white} allowFontScaling={false}>
                {b.label}
              </T>
            </View>
          </Marker>
        ))}
      </MapView>
      {name && (
        <View pointerEvents="none" style={[{ position: 'absolute', left: 12, right: 12, bottom: 34, alignItems: 'center' }]}>
          <View style={[{ borderRadius: R.full, backgroundColor: C.white, paddingHorizontal: 14, paddingVertical: 6 }, shadowMd]}>
            <T size={13} weight={600} numberOfLines={1}>
              {name}
            </T>
          </View>
        </View>
      )}
    </View>
  )
}
