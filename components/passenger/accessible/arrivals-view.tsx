'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { LatLng, NearbyStop, Trip } from '@/lib/bus-data'
import { placeArrivals, placesAround, type PlaceArrival, type StopPlace } from '@/lib/nearby-stops'
import { metersLabel, stopLabel } from '@/lib/plan-format'
import { distanceMeters } from '@/lib/route-geometry'
import { SAY } from '@/lib/guide-script'
import { etaLabel, type Arrival } from '@/lib/live-arrivals'
import { speak } from '@/lib/speech'
import { interpretStationCommand } from '@/lib/station-voice'
import { useNow } from '@/lib/use-now'
import { useStationsState } from '@/lib/use-stations'
import { cn } from '@/lib/utils'
import { interpretChoice, interpretHeard } from '@/lib/voice-command'
import { BackBar } from './back-bar'
import { A11Y_COLORS, type A11yColor } from './big-button'
import { useHeard, useVoiceInput } from './voice-input'

/** Without a position by then, the sample area is used, and said to be one. */
const LOCATE_MS = 6000
const TILE_COLORS: A11yColor[] = ['orange', 'blue', 'green', 'purple']

/** How long the question which way waits for its answer. */
const WAY_MS = 30_000

function spoken(a: Arrival) {
  return a.status === 'at-stop' ? `Xe số ${a.route} đi ${a.headsign} đang ở trạm` : `Xe số ${a.route} đi ${a.headsign} đến sau ${a.minutes} phút`
}

type Props = {
  /** The stops around the rider or in the sample area, nearest first, and the point they are near to. */
  stops: NearbyStop[]
  here: LatLng
  fromGps: boolean
  locating: boolean
  nothingNear: boolean
  /** The name of the stop chosen from the list; null while choosing. */
  picked: string | null
  onPick: (place: string | null) => void
  onFollow: (trip: Trip) => void
  onBack: () => void
}

/** The buses about to call at a stop nearby, which the rider chooses when there are several. Choosing one starts the guide that says when it pulls in. */
export function ArrivalsView({ stops: nearby, here, fromGps, locating, nothingNear, picked, onPick, onFollow, onBack }: Props) {
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), LOCATE_MS)
    return () => clearTimeout(timer)
  }, [])
  // The stops as they were found: the list must not change under the rider's finger while they walk.
  const [chosen, setChosen] = useState<{ places: StopPlace[]; fromGps: boolean } | null>(null)
  const settled = fromGps || !locating || waited
  if (settled && (!chosen || (fromGps && !chosen.fromGps))) {
    setChosen({ places: placesAround(nearby.map((s) => ({ ...s, meters: distanceMeters(here, s.position) }))), fromGps })
  }
  const choices = chosen && chosen.places.length > 1 ? chosen.places : null
  const choosing = choices !== null && !choices.some((p) => p.name === picked)
  const STOP = choices ? (choices.find((p) => p.name === picked) ?? undefined) : chosen?.places[0]
  const stopIds = useMemo(() => STOP?.stops.map((s) => s.id) ?? [], [STOP])
  const { stations, failed } = useStationsState(stopIds, { city: true })
  const now = useNow(1000)
  const loaded = STOP && now !== null ? placeArrivals(STOP, stations, (id) => failed.includes(id), now) : null
  const arrivals = loaded?.buses ?? null
  const offline = stopIds.length > 0 && stopIds.every((id) => !stations[id] && failed.includes(id))
  const ready = arrivals !== null
  const { hears } = useVoiceInput()

  function listSpeech() {
    if (!chosen) return SAY.locating
    const unknown = chosen.fromGps ? '' : `${SAY.sampleLocation(nothingNear)} `
    if (choosing) return `${unknown}${SAY.chooseStop(choices.map((s) => ({ name: s.name, distance: metersLabel(s.meters) })), hears)}`.trim()
    if (!STOP) return SAY.locating
    const distance = metersLabel(STOP.meters)
    // The rider who chose the stop has just heard where it is.
    const where = choices ? SAY.stopChosen(STOP.name, distance) : `${unknown}${SAY.nearestStop(STOP.name, distance)}`.trim()
    if (offline) return SAY.offline
    if (!arrivals) return `${where} ${SAY.arrivalsLoading}`
    if (arrivals.length === 0) return `${where} ${SAY.arrivalsNone}`
    return `${where} ${SAY.arrivals(Boolean(loaded?.real), arrivals.map((a) => ({ route: a.route, headsign: a.headsign, minutes: a.minutes, here: a.status === 'at-stop' })), hears)}`
  }

  // Read the list once it has loaded, and again when it changes between real and simulated buses.
  // "Loading" is only said when it takes a while.
  useEffect(() => {
    const timer = setTimeout(() => speak(listSpeech()), ready || offline || choosing ? 0 : 1500)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, offline, choosing, chosen, STOP, loaded?.real])

  /** The buses of one route in both directions, just asked about. */
  const whichWay = useRef<{ buses: PlaceArrival[]; until: number } | null>(null)

  // The number or name of a stop; after that, "xe số 50" or just the number follows that bus.
  useHeard((text) => {
    const heard = interpretHeard(text, false)?.kind
    if (choosing) {
      if (heard === 'arrivals') speak(listSpeech())
      else {
        const choice = interpretChoice(text, choices.map((p) => p.name))
        if (choice === null) return false
        if (choice === 'unknown') speak(SAY.stopUnknown(choices.length), { remember: false })
        else onPick(choices[choice].name)
      }
      return true
    }
    if (choices && (heard === 'back' || /(?:trạm khác|(?:chọn|đổi) (?:lại )?trạm)/iu.test(text.normalize('NFC')))) {
      onPick(null)
      return true
    }
    const ways = whichWay.current
    if (ways && Date.now() < ways.until) {
      const way = interpretChoice(text, ways.buses.map((a) => a.headsign))
      if (typeof way === 'number') {
        whichWay.current = null
        follow(ways.buses[way])
        return true
      }
    }
    const all = loaded?.all ?? []
    const said = interpretStationCommand(text, all.map((a) => a.route), true)
    const buses = said && (said.kind === 'board' || said.kind === 'eta') ? all.filter((a) => a.route === said.route) : []
    if (buses.length > 1) {
      whichWay.current = { buses, until: Date.now() + WAY_MS }
      speak(SAY.whichWay(buses[0].route, buses.map((a) => a.headsign)), { remember: false })
    } else if (buses.length === 1) follow(buses[0])
    else if (said?.kind === 'not-here' && loaded && /(?:^|\s)(?:xe|tuyến|số)\s/iu.test(text.normalize('NFC'))) speak(SAY.busNotHere(said.said), { remember: false })
    else if (said?.kind === 'next' || heard === 'arrivals') speak(listSpeech())
    else return false
    return true
  })

  function follow(a: PlaceArrival) {
    onFollow({
      id: -1,
      name: `Chờ xe ${a.route}`,
      destination: a.headsign,
      route: a.route,
      fromStopId: a.stop.id,
      duration: loaded?.real ? etaLabel(a) : `${etaLabel(a)} (mô phỏng)`,
      steps: [
        { kind: 'walk', text: `Đi bộ đến trạm ${stopLabel(a.stop)}.` },
        { kind: 'bus', text: `Đón xe buýt số ${a.route} hướng ${a.headsign}.` },
      ],
      legs: [{ route: a.route, direction: Number(a.lineKey.split('.').at(-1)), fromStopId: a.stop.id, fromStopName: stopLabel(a.stop) }],
    })
  }

  return (
    <div className="flex flex-1 flex-col">
      <BackBar key={choosing ? 'choose' : 'buses'} title={choosing ? 'Chọn trạm' : 'Xe sắp đến'} onBack={onBack} backLabel={choices && !choosing ? 'Quay lại danh sách trạm' : undefined} onRepeat={() => speak(listSpeech())} />
      {STOP && (
        <p className="mb-4 text-xl font-bold">
          Trạm {STOP.name} · {metersLabel(STOP.meters)}
        </p>
      )}
      {chosen && !chosen.fromGps && <p className="mb-4 text-base font-medium text-muted-foreground">Vị trí mẫu, chưa phải vị trí của bạn</p>}
      {choosing ? (
        <ol className="flex flex-col gap-3">
          {choices.map((s, i) => (
            <li key={s.name}>
              <button
                type="button"
                onClick={() => onPick(s.name)}
                aria-label={`Số ${i + 1}: trạm ${s.name}, cách ${metersLabel(s.meters)}`}
                className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-white p-3 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
              >
                <span
                  className={cn('flex h-20 min-w-20 shrink-0 items-center justify-center rounded-2xl px-2 text-4xl font-extrabold', A11Y_COLORS[TILE_COLORS[i % TILE_COLORS.length]])}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-2xl font-extrabold leading-tight">{s.name}</span>
                  <span className="block text-lg font-bold leading-snug">Cách {metersLabel(s.meters)}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : arrivals === null ? (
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
