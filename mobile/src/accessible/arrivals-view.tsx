import { useEffect, useMemo } from 'react'
import { View } from 'react-native'
import type { Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { etaLabel, stationArrivals, type Arrival } from '@/lib/live-arrivals'
import { metersLabel } from '@/lib/plan-format'
import { interpretStationCommand } from '@/lib/station-voice'
import { interpretHeard } from '@/lib/voice-command'
import { Button, T } from '~/components/ui'
import { useNearStops, useNow, useStations } from '~/lib/hooks'
import { useRiderLocation } from '~/lib/location'
import { speak } from '~/lib/speech'
import { C, type A11yColor } from '~/lib/theme'
import { BackBar, BigRow, Tile } from './controls'
import { useHeard, useVoiceInput } from './voice-input'

const TILE_COLORS: A11yColor[] = ['orange', 'blue', 'green', 'purple']
const MAX = 4

function spoken(a: Arrival) {
  return a.status === 'at-stop' ? `Xe số ${a.route} đi ${a.headsign} đang ở trạm` : `Xe số ${a.route} đi ${a.headsign} đến sau ${a.minutes} phút`
}

/** The buses about to call at the nearest stop. Choosing one starts the guide that says when it pulls in. */
export function ArrivalsView({ onFollow, onBack }: { onFollow: (trip: Trip) => void; onBack: () => void }) {
  const { source, locating } = useRiderLocation()
  const { hears } = useVoiceInput()
  const near = useNearStops()
  const stop = near.data?.[0]
  const ids = useMemo(() => (stop ? [stop.id] : []), [stop?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const { stations, failed, retry } = useStations(ids, { city: true })
  const now = useNow(1000)
  const loaded = stop && stations[stop.id]
  const arrivals = loaded && !loaded.pending ? stationArrivals(loaded.lines, stop.id, now).slice(0, MAX) : null

  const where = stop ? SAY.nearestStop(stop.name, metersLabel(stop.meters)) : ''
  const sample = source === 'sample' ? `${SAY.sampleLocation} ` : ''
  const offline = near.failed || (failed && !loaded)
  const message = offline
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

  const listSpeech = () => (message !== null ? `${where} ${message}`.trim() : `${sample}${where} ${SAY.arrivals(Boolean(loaded?.real), (arrivals ?? []).map((a) => ({ route: a.route, headsign: a.headsign, minutes: a.minutes, here: a.status === 'at-stop' })), hears)}`)

  // Read the list once it has loaded, again when it changes between real and simulated buses, and whatever stops it from loading. "Loading" is only said when it takes a while.
  const loading = !offline && arrivals === null && near.data?.length !== 0
  useEffect(() => {
    const timer = setTimeout(() => speak(listSpeech()), loading ? 1500 : 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, stop?.id, loaded?.real])

  // "Xe số 50" or just the number follows that bus.
  useHeard((text) => {
    const said = interpretStationCommand(text, (arrivals ?? []).map((a) => a.route), true)
    const chosen = said && (said.kind === 'board' || said.kind === 'eta') ? arrivals?.find((a) => a.route === said.route) : undefined
    if (chosen) follow(chosen)
    else if (said?.kind === 'next' || interpretHeard(text, false)?.kind === 'arrivals') speak(listSpeech())
    else return false
    return true
  })

  function follow(a: Arrival) {
    if (!stop) return
    onFollow({
      id: -1,
      name: `Chờ xe ${a.route}`,
      destination: a.headsign,
      route: a.route,
      fromStopId: stop.id,
      duration: loaded?.real ? etaLabel(a) : `${etaLabel(a)} (mô phỏng)`,
      steps: [
        { kind: 'walk', text: `Đi bộ khoảng ${metersLabel(stop.meters)} đến trạm ${stop.name}${stop.street ? `, ${stop.street}` : ''}.` },
        { kind: 'bus', text: `Đón xe buýt số ${a.route} hướng ${a.headsign}.` },
      ],
      legs: [{ route: a.route, direction: Number(a.lineKey.split('.').at(-1)), fromStopId: stop.id, fromStopName: stop.name }],
    })
  }

  return (
    <View>
      <BackBar title="Xe sắp đến" onBack={onBack} onRepeat={() => speak(listSpeech())} />
      <View style={{ gap: 14 }}>
        {stop && (
          <T size={19} weight={700}>
            Trạm {stop.name}
            {stop.street ? `, ${stop.street}` : ''} · {metersLabel(stop.meters)}
          </T>
        )}
        {source === 'sample' && !locating && (
          <T size={16} weight={600}>
            Đang dùng vị trí mẫu gần ĐH Bách Khoa vì chưa có vị trí của bạn.
          </T>
        )}
        {message !== null ? (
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
