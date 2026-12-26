'use client'

import { useEffect, useMemo, useState } from 'react'
import type { NearbyStop, Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { etaLabel, stationArrivals, type Arrival } from '@/lib/live-arrivals'
import { speak } from '@/lib/speech'
import { interpretStationCommand } from '@/lib/station-voice'
import { useNow } from '@/lib/use-now'
import { useStationsState } from '@/lib/use-stations'
import { cn } from '@/lib/utils'
import { interpretHeard } from '@/lib/voice-command'
import { BackBar } from './back-bar'
import { A11Y_COLORS, type A11yColor } from './big-button'
import { useHeard, useVoiceInput } from './voice-input'

/** Without a position by then, the sample area is used, and said to be one. */
const LOCATE_MS = 6000
const TILE_COLORS: A11yColor[] = ['orange', 'blue', 'green', 'purple']
const MAX = 4

function spoken(a: Arrival) {
  return a.status === 'at-stop' ? `Xe số ${a.route} đi ${a.headsign} đang ở trạm` : `Xe số ${a.route} đi ${a.headsign} đến sau ${a.minutes} phút`
}

type Props = {
  /** The nearest stop, around the rider or in the sample area. */
  stop: NearbyStop
  fromGps: boolean
  locating: boolean
  nothingNear: boolean
  onFollow: (trip: Trip) => void
  onBack: () => void
}

/** The buses about to call at the nearest stop. Choosing one starts the guide that says when it pulls in. */
export function ArrivalsView({ stop: nearest, fromGps, locating, nothingNear, onFollow, onBack }: Props) {
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), LOCATE_MS)
    return () => clearTimeout(timer)
  }, [])
  // The nearest stop as it was found: the list must not change under the rider's finger while they walk.
  const [chosen, setChosen] = useState<{ stop: NearbyStop; fromGps: boolean } | null>(null)
  const settled = fromGps || !locating || waited
  if (settled && (!chosen || (fromGps && !chosen.fromGps))) setChosen({ stop: nearest, fromGps })
  const STOP = chosen?.stop
  const stopId = STOP?.id
  const stopIds = useMemo(() => (stopId ? [stopId] : []), [stopId])
  const { stations, failed } = useStationsState(stopIds, { city: true })
  const now = useNow(1000)
  const loaded = STOP && stations[STOP.id]
  const arrivals = STOP && loaded && !loaded.pending && now !== null ? stationArrivals(loaded.lines, STOP.id, now).slice(0, MAX) : null
  const offline = !loaded && stopId !== undefined && failed.includes(stopId)
  const ready = arrivals !== null
  const { hears } = useVoiceInput()

  function listSpeech() {
    if (!STOP) return SAY.locating
    const unknown = chosen.fromGps ? '' : `${nothingNear ? SAY.noStopNear : ''} ${SAY.sampleLocation} `
    const where = `${unknown}${SAY.nearestStop(STOP.name, STOP.distance)}`.trim()
    if (offline) return SAY.offline
    if (!arrivals) return `${where} ${SAY.arrivalsLoading}`
    if (arrivals.length === 0) return `${where} ${SAY.arrivalsNone}`
    return `${where} ${SAY.arrivals(Boolean(loaded?.real), arrivals.map((a) => ({ route: a.route, headsign: a.headsign, minutes: a.minutes, here: a.status === 'at-stop' })), hears)}`
  }

  // Read the list once it has loaded, and again when it changes between real and simulated buses.
  // "Loading" is only said when it takes a while.
  useEffect(() => {
    const timer = setTimeout(() => speak(listSpeech()), ready || offline ? 0 : 1500)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, offline, stopId, loaded?.real])

  // "Xe số 50" or just the number follows that bus.
  useHeard((text) => {
    const said = interpretStationCommand(text, (arrivals ?? []).map((a) => a.route), true)
    const chosenBus = said && (said.kind === 'board' || said.kind === 'eta') ? arrivals?.find((a) => a.route === said.route) : undefined
    if (chosenBus) follow(chosenBus)
    else if (said?.kind === 'next' || interpretHeard(text, false)?.kind === 'arrivals') speak(listSpeech())
    else return false
    return true
  })

  function follow(a: Arrival) {
    if (!STOP) return
    onFollow({
      id: -1,
      name: `Chờ xe ${a.route}`,
      destination: a.headsign,
      route: a.route,
      fromStopId: STOP.id,
      duration: loaded?.real ? etaLabel(a) : `${etaLabel(a)} (mô phỏng)`,
      steps: [
        { kind: 'walk', text: `Đi bộ ${STOP.distance} đến trạm ${[STOP.name, STOP.street].filter(Boolean).join(', ')}.` },
        { kind: 'bus', text: `Đón xe buýt số ${a.route} hướng ${a.headsign}.` },
      ],
      legs: [{ route: a.route, direction: Number(a.lineKey.split('.').at(-1)), fromStopId: STOP.id, fromStopName: STOP.name }],
    })
  }

  return (
    <div className="flex flex-1 flex-col">
      <BackBar title="Xe sắp đến" onBack={onBack} onRepeat={() => speak(listSpeech())} />
      {STOP && (
        <p className="mb-4 text-xl font-bold">
          Trạm {[STOP.name, STOP.street].filter(Boolean).join(', ')} · {STOP.distance}
          {!chosen.fromGps && <span className="block text-base font-medium text-muted-foreground">Vị trí mẫu, chưa phải vị trí của bạn</span>}
        </p>
      )}
      {arrivals === null ? (
        <p className="text-xl font-bold">{offline ? SAY.offline : STOP ? 'Đang tải xe sắp đến…' : 'Đang tìm vị trí của bạn…'}</p>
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
      {ready && (
        <p className="mt-4 text-base font-medium text-muted-foreground">{loaded?.real ? 'Giờ đến thật, theo hệ thống xe buýt thành phố.' : 'Giờ đến mô phỏng: chưa có dữ liệu xe thật tại trạm này.'}</p>
      )}
    </div>
  )
}
