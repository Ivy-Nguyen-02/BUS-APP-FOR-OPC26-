'use client'

import dynamic from 'next/dynamic'

function Loading() {
  return (
    <div className="flex size-full items-center justify-center bg-muted text-sm text-muted-foreground">
      Đang tải bản đồ…
    </div>
  )
}

/**
 * Google Maps when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is set; otherwise the
 * OpenStreetMap (Leaflet) map, so the app still works without a key.
 */
export const BusMap = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
  ? dynamic(() => import('./google-map'), { ssr: false, loading: Loading })
  : dynamic(() => import('./leaflet-map'), { ssr: false, loading: Loading })

export type { MapSegment, MapStop } from './types'
