'use client'

import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect, useMemo } from 'react'
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, ZoomControl } from 'react-leaflet'
import type { LatLng } from '@/lib/bus-data'
import { crowdLevel } from '@/lib/crowd-sim'
import type { BusState, Selection, SosCall, StopState } from '@/lib/dispatch-sim'
import type { RouteNetwork } from '@/lib/hcmc-routes'
import { LOAD_COLORS, ROUTE_COLORS, WAIT_COLORS } from './colors'


export type DispatchMapProps = {
  network: RouteNetwork
  routes: Set<string>
  showStops: boolean
  buses: BusState[]
  stops: StopState[]
  sos: SosCall[]
  sosBusIds: Set<string>
  selected: Selection | null
  focus: { point: LatLng; key: string } | null
  onSelect: (selection: Selection) => void
}

const iconCache = new Map<string, L.DivIcon>()

function busIcon(label: string, color: string, alarm: boolean, selected: boolean, lost: boolean) {
  const key = [label, color, alarm, selected, lost].join('|')
  let icon = iconCache.get(key)
  if (!icon) {
    const ring = alarm ? 'ring-4 ring-red-500 animate-pulse' : selected ? 'ring-4 ring-sky-400' : 'ring-2 ring-white'
    icon = L.divIcon({
      className: '',
      html: `<div class="flex h-6 items-center justify-center rounded-full px-2 text-[11px] font-bold text-white shadow-md ${ring} ${lost ? 'opacity-70 border-2 border-dashed border-white' : ''}" style="background:${color}">${label}</div>`,
      iconSize: [40, 24],
      iconAnchor: [20, 12],
    })
    iconCache.set(key, icon)
  }
  return icon
}

const sosIcon = L.divIcon({
  className: '',
  html: '<div class="relative flex size-8 items-center justify-center"><span class="absolute inline-flex size-full animate-ping rounded-full bg-red-500/60"></span><span class="relative flex size-6 items-center justify-center rounded-full bg-red-600 text-[10px] font-extrabold text-white ring-2 ring-white">SOS</span></div>',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
})

function Focus({ focus }: { focus: DispatchMapProps['focus'] }) {
  const map = useMap()
  useEffect(() => {
    if (focus) map.flyTo(focus.point, Math.max(map.getZoom(), 15), { duration: 0.8 })
    // Fly only when the dispatcher picks something new, not on every position tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, focus?.key])
  return null
}

export default function DispatchMap({ network, routes, showStops, buses, stops, sos, sosBusIds, selected, focus, onSelect }: DispatchMapProps) {
  const lines = useMemo(
    () => network.routes.filter((r) => routes.has(r.ref)).flatMap((r) => r.directions.map((d) => ({ key: d.key, ref: r.ref, path: d.path }))),
    [network, routes],
  )
  const visibleStops = stops.filter((s) => s.stop.services.some((sv) => routes.has(sv.direction.routeRef)))

  return (
    <MapContainer center={[10.80, 106.70]} zoom={12} scrollWheelZoom zoomControl={false} className="size-full" preferCanvas>
      <ZoomControl position="bottomright" />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · tiles <a href="https://www.openstreetmap.fr">OSM France</a>'
        url="https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png"
        subdomains="abc"
        maxZoom={20}
      />
      {lines.map((l) => (
        <Polyline key={l.key} positions={l.path} pathOptions={{ color: ROUTE_COLORS[l.ref], weight: 3.5, opacity: 0.55 }} />
      ))}
      {showStops &&
        visibleStops.map((s) => {
          const id = String(s.stop.osmId)
          const offline = s.camOfflineSince !== null
          const isSelected = selected?.kind === 'stop' && selected.id === id
          const color = offline ? '#111827' : WAIT_COLORS[crowdLevel(s.waiting)]
          return (
            <CircleMarker
              key={id}
              center={s.stop.position}
              radius={isSelected ? 9 : offline ? 6 : 4 + Math.min(4, s.waiting / 4)}
              pathOptions={{
                color: isSelected ? '#0ea5e9' : offline ? '#111827' : '#ffffff',
                weight: isSelected ? 3 : 1.5,
                fillColor: color,
                fillOpacity: offline ? 0.25 : 0.9,
                dashArray: offline ? '3 3' : undefined,
              }}
              eventHandlers={{ click: () => onSelect({ kind: 'stop', id }) }}
            >
              <Tooltip direction="top">
                {s.stop.name} · {offline ? 'Camera mất kết nối' : `${s.waiting} người chờ`}
              </Tooltip>
            </CircleMarker>
          )
        })}
      {buses
        .filter((b) => routes.has(b.bus.routeRef))
        .map((b) => {
          const lost = b.gpsLostSince !== null
          const color = lost ? LOAD_COLORS.lost : LOAD_COLORS[b.load.level]
          const isSelected = selected?.kind === 'bus' && selected.id === b.bus.id
          return (
            <Marker
              key={b.bus.id}
              position={b.position}
              icon={busIcon(b.bus.routeDisplay, color, sosBusIds.has(b.bus.id), isSelected, lost)}
              zIndexOffset={isSelected ? 2000 : 1000}
              eventHandlers={{ click: () => onSelect({ kind: 'bus', id: b.bus.id }) }}
            >
              <Tooltip direction="top" offset={[0, -12]}>
                {b.bus.plate} · {lost ? 'mất GPS' : `${b.load.onboard} khách`}
              </Tooltip>
            </Marker>
          )
        })}
      {sos
        .filter((c) => c.position)
        .map((c) => (
          <Marker key={c.id} position={c.position!} icon={sosIcon} zIndexOffset={3000} eventHandlers={{ click: () => onSelect({ kind: 'sos', id: c.id }) }}>
            <Tooltip direction="top">SOS · {c.plate}</Tooltip>
          </Marker>
        ))}
      <Focus focus={focus} />
    </MapContainer>
  )
}
