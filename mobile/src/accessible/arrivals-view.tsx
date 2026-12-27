import { useEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native'
import type { Trip } from '@/lib/bus-data'
import type { NearStop } from '@/lib/plan-types'
import { SAY, atStop } from '@/lib/guide-script'
import { etaLabel, type Arrival } from '@/lib/live-arrivals'
import { placeArrivals, placesAround, type PlaceArrival, type StopPlace } from '@/lib/nearby-stops'
import { metersLabel, stopLabel } from '@/lib/plan-format'
import { interpretStationCommand } from '@/lib/station-voice'
import { interpretChoice, interpretHeard } from '@/lib/voice-command'
import { Button, T } from '~/components/ui'
import { useNearStops, useNow, useStations } from '~/lib/hooks'
import { useRiderLocation } from '~/lib/location'
import { speak } from '~/lib/speech'
import { C, type A11yColor } from '~/lib/theme'
import { BackBar, BigRow, Tile } from './controls'
import { useHeard, useVoiceInput } from './voice-input'

const TILE_COLORS: A11yColor[] = ['orange', 'blue', 'green', 'purple']

/** How long the question which way waits for its answer. */
const WAY_MS = 30_000

function spoken(a: Arrival) {
  return a.status === 'at-stop' ? `Xe số ${a.route} đi ${a.headsign} đang ở trạm` : `Xe số ${a.route} đi ${a.headsign} đến sau ${a.minutes} phút`
}

/** The buses about to call at a stop nearby, which the rider chooses when there are several. Choosing one starts the guide that says when it pulls in. */
export function ArrivalsView({ picked, onPick, onFollow, onBack }: { /** The name of the stop chosen from the list; null while choosing. */ picked: string | null; onPick: (place: string | null) => void; onFollow: (trip: Trip) => void; onBack: () => void }) {
  const { source, locating } = useRiderLocation()
  const { hears, speaks } = useVoiceInput()
  const byVoice = hears || (speaks && 'button')
  const near = useNearStops(12)
  // The stops as they were found: the list must not change under the rider's finger while they walk.
  const [found, setFound] = useState<{ places: StopPlace<NearStop>[]; source: string } | null>(null)
  if (near.data && (!found || (source === 'gps' && found.source !== 'gps'))) {
    setFound({ places: placesAround(near.data), source })
  }
  const choices = found && found.places.length > 1 ? found.places : null
  const choosing = choices !== null && !choices.some((p) => p.name === picked)
  const stop = choices ? (choices.find((p) => p.name === picked) ?? undefined) : found?.places[0]
  const ids = useMemo(() => stop?.stops.map((s) => s.id) ?? [], [stop])
  const { stations, failed, retry } = useStations(ids, { city: true })
  const now = useNow(1000)
  const loaded = stop ? placeArrivals(stop, stations, () => failed, now) : null
  const arrivals = loaded?.buses ?? null

  // The rider who chose the stop has just heard where it is.
  const where = stop ? (choices ? SAY.stopChosen(stop.name, metersLabel(stop.meters)) : SAY.nearestStop(stop.name, metersLabel(stop.meters))) : ''
  const sample = source === 'sample' ? `${SAY.sampleLocation(false)} ` : ''
  const offline = (near.failed && !found) || (failed && stop !== undefined && ids.every((id) => !stations[id]))
  const message = choosing
    ? null
    : offline
    ? SAY.offline
    : near.data?.length === 0
      ? SAY.noStopNear
      : arrivals === null
        ? locating
          ? SAY.locating
          : SAY.arrivalsLoading
        : arrivals.length === 0
          ? SAY.arrivalsNone
          : null

  const listSpeech = () => choosing ? `${sample}${SAY.chooseStop(choices.map((s) => ({ name: s.name, distance: metersLabel(s.meters) })), byVoice)}` : (message !== null ? `${where} ${message}`.trim() : `${choices ? '' : sample}${where} ${SAY.arrivals(Boolean(loaded?.real), (arrivals ?? []).map((a) => ({ route: a.route, headsign: a.headsign, minutes: a.minutes, here: a.status === 'at-stop' })), byVoice)}`)

  // Read the list once it has loaded, again when it changes between real and simulated buses, and whatever stops it from loading. "Loading" is only said when it takes a while.
  const loading = !choosing && !offline && arrivals === null && near.data?.length !== 0
  useEffect(() => {
    const timer = setTimeout(() => speak(listSpeech()), loading ? 1500 : 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, choosing, found, stop, loaded?.real])

  /** The buses of one route in both directions, just asked about. */
  const whichWay = useRef<{ buses: PlaceArrival[]; until: number } | null>(null)

  // The number or name of a stop; after that, "xe số 50" or just the number follows that bus.
  useHeard((text, certain) => {
    const heard = interpretHeard(text, false)?.kind
    if (choosing) {
      if (heard === 'arrivals') speak(listSpeech())
      else {
        const choice = interpretChoice(text, choices.map((p) => p.name))
        if (choice === null || (certain && choice === 'unknown')) return false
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
    else if (said?.kind === 'not-here' && !certain && loaded && /(?:^|\s)(?:xe|tuyến|số)\s/iu.test(text.normalize('NFC'))) speak(SAY.busNotHere(said.said), { remember: false })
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
    <View>
      <BackBar key={choosing ? 'choose' : 'buses'} title={choosing ? 'Chọn trạm' : 'Xe sắp đến'} onBack={onBack} backLabel={choices && !choosing ? 'Quay lại danh sách trạm' : undefined} onRepeat={() => speak(listSpeech())} />
      <View style={{ gap: 14 }}>
        {stop && (
          <T size={19} weight={700}>
            Trạm {stop.name} · {metersLabel(stop.meters)}
          </T>
        )}
        {source === 'sample' && !locating && (
          <T size={16} weight={600}>
            Đang dùng vị trí mẫu gần ĐH Bách Khoa vì chưa có vị trí của bạn.
          </T>
        )}
        {choosing ? (
          choices.map((s, i) => (
            <BigRow key={s.name} label={`Số ${i + 1}: ${atStop(s.name)}, cách ${metersLabel(s.meters)}`} onPress={() => onPick(s.name)}>
              <Tile color={TILE_COLORS[i % TILE_COLORS.length]} label={String(i + 1)} />
              <View style={{ flex: 1 }}>
                <T size={22} weight={800}>
                  {s.name}
                </T>
                <T size={17} weight={700}>
                  Cách {metersLabel(s.meters)}
                </T>
              </View>
            </BigRow>
          ))
        ) : message !== null ? (
          <T size={20} weight={700}>
            {message}
          </T>
        ) : (
          arrivals?.map((a, i) => (
            <BigRow key={a.lineKey} label={`${spoken(a)}. Chạm để theo dõi xe này.`} onPress={() => follow(a)}>
              <Tile color={TILE_COLORS[i % TILE_COLORS.length]} label={a.route} />
              <View style={{ flex: 1 }}>
                <T size={27} weight={800}>
                  {etaLabel(a)}
                </T>
                <T size={17} weight={700}>
                  Đi {a.headsign}
                </T>
              </View>
            </BigRow>
          ))
        )}
        {arrivals !== null && (
          <T size={15} weight={500} color={C.mutedForeground}>
            {loaded?.real ? 'Giờ đến thật, theo hệ thống xe buýt thành phố.' : 'Giờ đến mô phỏng: chưa có dữ liệu xe thật tại trạm này.'}
          </T>
        )}
        {offline && (
          <Button
            label="Thử lại"
            tone="dark"
            onPress={() => {
              if (near.failed) near.retry()
              else retry()
            }}
            style={{ minHeight: 72 }}
          />
        )}
      </View>
    </View>
  )
}
