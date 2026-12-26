'use client'

import { useEffect, useState } from 'react'
import { NEARBY_STOPS, USER_LOCATION, type LatLng, type NearbyStop } from './bus-data'
import { simulatedWaitingAt } from './crowd-sim'
import type { NearStop } from './plan-types'
import { useGeolocation, type GpsFix } from './use-geolocation'

/** Stops put on the map. */
const LIMIT = 40
/** The nearest of them, listed with their buses. Live arrivals can be asked for 8 stops at a time. */
export const LISTED_STOPS = 8

const metersLabel = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 10) * 10} m`)

/**
 * The rider's position and the stops around it: real GPS where there is a fix and a stop in
 * reach, otherwise the default area around ĐH Bách khoa with `note` saying why.
 */
export function useNearby(): { here: LatLng; fromGps: boolean; stops: NearbyStop[]; note: string | null; /** The position, or the stops around it, may still come. */ locating: boolean; /** The position is known, but no bus stop is within reach of it. */ nothingNear: boolean; /** The position itself, even before the stops around it are known. */ at: LatLng | null; /** As the GPS last gave it. */ gps: GpsFix | null } {
  const { status, fix } = useGeolocation()
  // ~100 m steps, so GPS jitter does not reload the list.
  const near = fix ? fix.position.map((v) => v.toFixed(3)).join(',') : null
  const [found, setFound] = useState<{ near: string; stops: NearbyStop[] | null } | null>(null)

  useEffect(() => {
    if (!near) return
    const controller = new AbortController()
    fetch(`/api/stops?near=${near}&limit=${LIMIT}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<NearStop[]>) : Promise.reject(new Error(String(res.status)))))
      .then((list) => {
        const stops = list.map((s) => ({
          id: s.id,
          name: s.name,
          street: s.street ?? '',
          distance: metersLabel(s.meters),
          position: s.position,
          waiting: simulatedWaitingAt(s.id, Date.now()),
        }))
        setFound({ near, stops })
      })
      .catch(() => {
        if (!controller.signal.aborted) setFound({ near, stops: null })
      })
    return () => controller.abort()
  }, [near])

  if (fix && found?.stops?.length) return { here: fix.position, fromGps: true, stops: found.stops, note: null, locating: false, nothingNear: false, at: fix.position, gps: fix }

  const area = 'Đang hiển thị quanh ĐH Bách khoa.'
  const note =
    status === 'denied'
      ? `Bạn chưa cho phép truy cập vị trí. ${area}`
      : status === 'unsupported'
        ? `Trình duyệt không hỗ trợ định vị. ${area}`
        : status === 'insecure'
          ? `Định vị cần kết nối HTTPS. ${area}`
          : status === 'unavailable'
            ? `Không lấy được vị trí. ${area}`
            : found && found.stops === null
              ? `Không tải được trạm quanh bạn. ${area}`
              : found
                ? `Không có trạm xe buýt nào trong 5 km quanh bạn. ${area}`
                : `Đang lấy vị trí của bạn… ${area}`
  return { here: USER_LOCATION, fromGps: false, stops: NEARBY_STOPS, note, locating: status === 'pending' || (fix !== null && found === null), nothingNear: fix !== null && found?.stops?.length === 0, at: fix?.position ?? null, gps: fix }
}
