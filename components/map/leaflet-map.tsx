'use client'

import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect, useMemo } from 'react'
import { Circle, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'
import type { LatLng } from '@/lib/bus-data'
import { BUS_SVG, stopToneClass, type BusMapProps, type MapStop } from './types'

function stopIcon(stop: MapStop) {
  const toneClass = stopToneClass(stop)
  const ring = stop.highlight ? 'ring-4 ring-traffic-busy' : 'ring-2 ring-white'
  const content = stop.badge
    ? `<span class="text-[11px] font-bold leading-none">${stop.badge}</span>`
    : '<span class="block size-2 rounded-full bg-white"></span>'
  return L.divIcon({
    className: '',
    html: `<div class="flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 shadow-md ${toneClass} ${ring}">${content}</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  })
}

function busIcon(label: string) {
  return L.divIcon({
    className: '',
    html: `<div class="flex items-center gap-1 rounded-full bg-driver py-1 pl-1.5 pr-2.5 text-driver-foreground shadow-lg ring-4 ring-white">${BUS_SVG}<span class="text-xs font-bold">${label}</span></div>`,
    iconSize: [72, 30],
    iconAnchor: [36, 15],
  })
}

const userIcon = L.divIcon({
  className: '',
  html: '<div class="relative flex size-5 items-center justify-center"><span class="absolute inline-flex size-full animate-ping rounded-full bg-sky-500/50"></span><span class="relative size-4 rounded-full border-[3px] border-white bg-sky-600 shadow"></span></div>',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
})

function FollowPosition({ position }: { position?: LatLng }) {
  const map = useMap()
  useEffect(() => {
    if (position) map.panTo(position, { animate: true, duration: 1 })
  }, [map, position])
  return null
}

/** Zooms to show all of `points` whenever a different set is passed. */
function FitTo({ points }: { points?: LatLng[] }) {
  const map = useMap()
  useEffect(() => {
    if (points && points.length >= 2) map.flyToBounds(points, { padding: [32, 32], duration: 0.8, maxZoom: 16 })
  }, [map, points])
  return null
}

/** Map with OpenStreetMap data (OSM France tiles), drawn with Leaflet. */
export default function LeafletMap({
  center,
  zoom = 15,
  segments = [],
  stops = [],
  onStopClick,
  bus,
  buses,
  user,
  radiusMeters,
  follow,
  fitTo,
}: BusMapProps) {
  // A loop route passes the same stop twice; one marker per stop is enough.
  const shownStops = useMemo(() => stops.filter((s, i) => stops.findIndex((o) => o.id === s.id) === i), [stops])
  const icons = useMemo(() => new Map(shownStops.map((s) => [s.id, stopIcon(s)])), [shownStops])
  const busLabel = bus?.label
  const currentBusIcon = useMemo(() => (busLabel ? busIcon(busLabel) : null), [busLabel])
  const fleetLabels = buses?.map((b) => b.label).join('|') ?? ''
  const fleetIcons = useMemo(
    () => new Map([...new Set(fleetLabels.split('|'))].map((label) => [label, busIcon(label)])),
    [fleetLabels],
  )

  return (
    <MapContainer
      center={center}
      zoom={zoom}
      scrollWheelZoom
      className="size-full"
      attributionControl
    >
      {/* OpenStreetMap France tile server: free, no key. tile.openstreetmap.org is not used because
          some Vietnamese networks block its DNS, which leaves the map blank. */}
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · tiles <a href="https://www.openstreetmap.fr">OSM France</a>'
        url="https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png"
        subdomains="abc"
        maxZoom={20}
      />
      {segments.map((segment, i) => (
        <Polyline
          key={i}
          positions={segment.positions}
          pathOptions={{
            color: segment.color,
            weight: segment.weight ?? 7,
            opacity: segment.opacity ?? 0.95,
            dashArray: segment.dashed ? '2 10' : undefined,
            lineCap: 'round',
            lineJoin: 'round',
          }}
        />
      ))}
      {bus && radiusMeters ? (
        <Circle
          center={bus.position}
          radius={radiusMeters}
          pathOptions={{ color: '#1d4ed8', weight: 1.5, dashArray: '6 6', fillOpacity: 0.04 }}
        />
      ) : null}
      {shownStops.map((stop) => (
        <Marker key={stop.id} position={stop.position} icon={icons.get(stop.id)} eventHandlers={onStopClick ? { click: () => onStopClick(stop.id) } : undefined}>
          <Tooltip direction="top" offset={[0, -12]}>
            {stop.name}
          </Tooltip>
        </Marker>
      ))}
      {user ? <Marker position={user} icon={userIcon} /> : null}
      {bus && currentBusIcon ? (
        <Marker position={bus.position} icon={currentBusIcon} zIndexOffset={1000} />
      ) : null}
      {buses?.map((b) => (
        <Marker key={b.id} position={b.position} icon={fleetIcons.get(b.label)} zIndexOffset={1000} />
      ))}
      <FollowPosition position={follow} />
      <FitTo points={fitTo} />
    </MapContainer>
  )
}
