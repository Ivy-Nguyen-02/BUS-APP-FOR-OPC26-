'use client'

import { useEffect } from 'react'
import {
  APIProvider,
  AdvancedMarker,
  AdvancedMarkerAnchorPoint,
  Circle,
  Map,
  Polyline,
  useMap,
} from '@vis.gl/react-google-maps'
import type { LatLng } from '@/lib/bus-data'
import { cn } from '@/lib/utils'
import { BUS_SVG, stopToneClass, type BusMapProps } from './types'

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ''
// Advanced markers need a Map ID; DEMO_MAP_ID is Google's ready-made one for development.
const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID'

const toLiteral = ([lat, lng]: LatLng) => ({ lat, lng })

function FollowPosition({ position }: { position?: LatLng }) {
  const map = useMap()
  useEffect(() => {
    if (map && position) map.panTo(toLiteral(position))
  }, [map, position])
  return null
}

export default function GoogleMap({
  center,
  zoom = 15,
  segments = [],
  stops = [],
  bus,
  user,
  radiusMeters,
  follow,
}: BusMapProps) {
  return (
    <APIProvider apiKey={API_KEY} language="vi" region="VN">
      <Map
        className="size-full"
        mapId={MAP_ID}
        defaultCenter={toLiteral(center)}
        defaultZoom={zoom}
        gestureHandling="greedy"
        disableDefaultUI
        zoomControl
        clickableIcons={false}
      >
        {segments.map((segment, i) => (
          <Polyline
            key={i}
            path={segment.positions.map(toLiteral)}
            strokeColor={segment.color}
            strokeWeight={segment.weight ?? 7}
            strokeOpacity={segment.opacity ?? 0.95}
          />
        ))}

        {bus && radiusMeters ? (
          <Circle
            center={toLiteral(bus.position)}
            radius={radiusMeters}
            strokeColor="#1d4ed8"
            strokeWeight={1.5}
            strokeOpacity={0.6}
            fillColor="#1d4ed8"
            fillOpacity={0.04}
            clickable={false}
          />
        ) : null}

        {stops.map((stop) => (
          <AdvancedMarker
            key={stop.id}
            position={toLiteral(stop.position)}
            title={stop.name}
            anchorPoint={AdvancedMarkerAnchorPoint.CENTER}
            zIndex={stop.highlight ? 10 : 1}
          >
            <div
              className={cn(
                'flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 shadow-md',
                stopToneClass(stop),
                stop.highlight ? 'ring-4 ring-traffic-busy' : 'ring-2 ring-white',
              )}
            >
              {stop.badge ? (
                <span className="text-[11px] font-bold leading-none">{stop.badge}</span>
              ) : (
                <span className="block size-2 rounded-full bg-white" />
              )}
            </div>
          </AdvancedMarker>
        ))}

        {user ? (
          <AdvancedMarker position={toLiteral(user)} title="Vị trí của bạn" anchorPoint={AdvancedMarkerAnchorPoint.CENTER}>
            <div className="relative flex size-5 items-center justify-center">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-sky-500/50" />
              <span className="relative size-4 rounded-full border-[3px] border-white bg-sky-600 shadow" />
            </div>
          </AdvancedMarker>
        ) : null}

        {bus ? (
          <AdvancedMarker
            position={toLiteral(bus.position)}
            title={`Xe buýt ${bus.label}`}
            anchorPoint={AdvancedMarkerAnchorPoint.CENTER}
            zIndex={1000}
          >
            <div className="flex items-center gap-1 rounded-full bg-driver py-1 pl-1.5 pr-2.5 text-driver-foreground shadow-lg ring-4 ring-white">
              <span dangerouslySetInnerHTML={{ __html: BUS_SVG }} className="flex" aria-hidden="true" />
              <span className="text-xs font-bold">{bus.label}</span>
            </div>
          </AdvancedMarker>
        ) : null}

        <FollowPosition position={follow} />
      </Map>
    </APIProvider>
  )
}
