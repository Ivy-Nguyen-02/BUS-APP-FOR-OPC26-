'use client'

import { useEffect } from 'react'
import { NEARBY_STOPS, type Trip } from '@/lib/bus-data'
import { etaLabel, stationArrivals, type Arrival } from '@/lib/live-arrivals'
import { speak } from '@/lib/speech'
import { useNow } from '@/lib/use-now'
import { useStations } from '@/lib/use-stations'
import { cn } from '@/lib/utils'
import { BackBar } from './back-bar'
import { A11Y_COLORS, type A11yColor } from './big-button'

const STOP = NEARBY_STOPS[0]
const STOP_IDS = [STOP.id]
const TILE_COLORS: A11yColor[] = ['orange', 'blue', 'green', 'purple']
const MAX = 4

function spoken(a: Arrival) {
  return a.status === 'at-stop' ? `Xe số ${a.route} đi ${a.headsign} đang ở trạm` : `Xe số ${a.route} đi ${a.headsign} đến sau ${a.minutes} phút`
}

/** The buses about to call at the nearest stop. Choosing one starts the guide that says when it pulls in. */
export function ArrivalsView({ onFollow, onBack }: { onFollow: (trip: Trip) => void; onBack: () => void }) {
  const stations = useStations(STOP_IDS)
  const now = useNow(1000)
  const loaded = stations[STOP.id]
  const arrivals = loaded && now !== null ? stationArrivals(loaded.lines, STOP.id, now).slice(0, MAX) : null
  const ready = arrivals !== null

  function listSpeech() {
    if (!arrivals) return `Trạm gần nhất là ${STOP.name}, cách ${STOP.distance}. Đang tải danh sách xe sắp đến.`
    if (arrivals.length === 0) return `Trạm gần nhất là ${STOP.name}, cách ${STOP.distance}. Hiện chưa có xe nào sắp đến.`
    return `Trạm gần nhất là ${STOP.name}, cách ${STOP.distance}. ${arrivals.map(spoken).join('. ')}. Chạm vào một xe để ứng dụng báo khi xe đến.`
  }

  // Read the list once it has loaded.
  useEffect(() => {
    if (ready) speak(listSpeech())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  function follow(a: Arrival) {
    onFollow({
      id: -1,
      name: `Chờ xe ${a.route}`,
      destination: a.headsign,
      route: a.route,
      fromStopId: STOP.id,
      duration: etaLabel(a),
      steps: [
        { kind: 'walk', text: `Đi bộ ${STOP.distance} đến trạm ${STOP.name}, ${STOP.street}.` },
        { kind: 'bus', text: `Đón xe buýt số ${a.route} hướng ${a.headsign}.` },
      ],
      legs: [{ route: a.route, direction: Number(a.lineKey.split('.').at(-1)), fromStopId: STOP.id, fromStopName: STOP.name }],
    })
  }

  return (
    <div className="flex flex-1 flex-col">
      <BackBar title="Xe sắp đến" onBack={onBack} onRepeat={() => speak(listSpeech())} />
      <p className="mb-4 text-xl font-bold">
        Trạm {STOP.name}, {STOP.street} · {STOP.distance}
      </p>
      {arrivals === null ? (
        <p className="text-xl font-bold">Đang tải xe sắp đến…</p>
      ) : arrivals.length === 0 ? (
        <p className="text-xl font-bold">Hiện chưa có xe nào sắp đến trạm này.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {arrivals.map((a, i) => (
            <li key={a.lineKey}>
              <button
                type="button"
                onClick={() => follow(a)}
                aria-label={`${spoken(a)}. Chạm để theo dõi xe này.`}
                className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-white p-3 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
              >
                <span
                  className={cn('flex h-20 min-w-20 shrink-0 items-center justify-center rounded-2xl px-2 text-4xl font-extrabold', A11Y_COLORS[TILE_COLORS[i % TILE_COLORS.length]])}
                  aria-hidden="true"
                >
                  {a.route}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-3xl font-extrabold leading-tight">{etaLabel(a)}</span>
                  <span className="block text-lg font-bold leading-snug">Đi {a.headsign}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
