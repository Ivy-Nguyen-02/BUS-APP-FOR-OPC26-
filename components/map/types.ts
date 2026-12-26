import type { LatLng } from '@/lib/bus-data'
import type { MapView } from '@/lib/use-map-stops'

export type MapSegment = { positions: LatLng[]; color: string; weight?: number; opacity?: number; /** Dotted, for the parts on foot. */ dashed?: boolean }
export type MapStop = {
  id: string
  name: string
  position: LatLng
  badge?: string
  tone?: 'passenger' | 'driver' | 'muted'
  /** A smaller dot, for when many stops are in view or a line must stay visible under them. It is just as easy to tap. */
  size?: 'small' | 'tiny'
  highlight?: boolean
}

export type BusMapProps = {
  center: LatLng
  zoom?: number
  segments?: MapSegment[]
  stops?: MapStop[]
  /** Tapping a stop marker. */
  onStopClick?: (id: string) => void
  /** What the map shows, once at the start and again after every move or zoom. */
  onViewChange?: (view: MapView) => void
  /** The user starts dragging the map themselves. */
  onDragStart?: () => void
  /** Tapping the map itself. */
  onMapClick?: (position: LatLng) => void
  bus?: { position: LatLng; label: string }
  /** Several live buses, for screens that watch a stop instead of riding one bus. */
  buses?: { id: string; position: LatLng; label: string }[]
  user?: LatLng
  radiusMeters?: number
  follow?: LatLng
  /** Zoom to fit these points when they change, e.g. a route the user picked. */
  fitTo?: LatLng[]
  /** Where the zoom buttons go, when something else sits in the top left corner; null for none (pinching and the wheel still zoom). */
  zoomPosition?: 'topleft' | 'bottomright' | null
  /** Lay the live traffic over the map. */
  traffic?: boolean
  /** Whether the traffic could be loaded, each time that changes. */
  onTrafficFailed?: (failed: boolean) => void
}

export const BUS_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/></svg>'

export function stopToneClass(stop: MapStop) {
  return stop.tone === 'driver'
    ? 'bg-driver text-driver-foreground'
    : stop.tone === 'muted'
      ? 'bg-muted-foreground text-white'
      : 'bg-passenger text-passenger-foreground'
}
