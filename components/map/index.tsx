'use client'

import dynamic from 'next/dynamic'

export function MapLoading() {
  return <div className="flex size-full items-center justify-center bg-muted text-sm text-muted-foreground">Đang tải bản đồ…</div>
}

export const BusMap = dynamic(() => import('./leaflet-map'), { ssr: false, loading: MapLoading })

/**
 * Names the map's code in the page's first HTML, so that it loads next to the page's own code, not after it.
 * Next only does so for parts drawn on the server, which Leaflet cannot be; so this one draws nothing.
 */
export const PreloadMap = dynamic(
  () => (typeof window === 'undefined' ? Promise.resolve(() => null) : import('./leaflet-map').then(() => () => null)),
  { loading: () => null },
)

export type { MapSegment, MapStop } from './types'
