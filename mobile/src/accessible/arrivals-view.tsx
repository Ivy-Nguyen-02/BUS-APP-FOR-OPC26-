import { useEffect, useMemo } from 'react'
import { View } from 'react-native'
import type { Trip } from '@/lib/bus-data'
import { etaLabel, stationArrivals, type Arrival } from '@/lib/live-arrivals'
import { metersLabel } from '@/lib/plan-format'
import { Button, T } from '~/components/ui'
import { useNearStops, useNow, useStations } from '~/lib/hooks'
import { useRiderLocation } from '~/lib/location'
import { speak } from '~/lib/speech'
import type { A11yColor } from '~/lib/theme'
import { BackBar, BigRow, Tile } from './controls'

const TILE_COLORS: A11yColor[] = ['orange', 'blue', 'green', 'purple']
const MAX = 4

function spoken(a: Arrival) {
  return a.status === 'at-stop' ? `Xe số ${a.route} đi ${a.headsign} đang ở trạm` : `Xe số ${a.route} đi ${a.headsign} đến sau ${a.minutes} phút`
}

/** The buses about to call at the nearest stop. Choosing one starts the guide that says when it pulls in. */
export function ArrivalsView({ onFollow, onBack }: { onFollow: (trip: Trip) => void; onBack: () => void }) {
  const { source, locating } = useRiderLocation()
  const near = useNearStops()
  const stop = near.data?.[0]
  const ids = useMemo(() => (stop ? [stop.id] : []), [stop?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const { stations, failed, retry } = useStations(ids)
  const now = useNow(1000)
  const loaded = stop && stations[stop.id]
  const arrivals = loaded ? stationArrivals(loaded.lines, stop.id, now).slice(0, MAX) : null

  const where = stop ? `Trạm gần nhất là ${stop.name}${stop.street ? `, ${stop.street}` : ''}, cách ${metersLabel(stop.meters)}.` : ''
  const sample = source === 'sample' ? 'Chưa có vị trí của bạn nên đang dùng vị trí mẫu gần Đại học Bách Khoa. ' : ''
  const offline = near.failed || (failed && !loaded)
  const message = offline
    ? 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi nhấn Thử lại.'
    : near.data?.length === 0
      ? 'Không có trạm xe buýt nào trong vòng 2 ki lô mét quanh bạn.'
      : arrivals === null
        ? locating
          ? 'Đang tìm vị trí của bạn.'
          : 'Đang tải xe sắp đến.'
        : arrivals.length === 0
          ? 'Hiện chưa có xe nào sắp đến trạm này.'
          : null

  const listSpeech = () => (message !== null ? `${where} ${message}`.trim() : `${sample}${where} ${(arrivals ?? []).map(spoken).join('. ')}. Chạm vào một xe để ứng dụng báo khi xe đến.`)

  // Read the list once it has loaded, and whatever stops it from loading. "Loading" is only said when it takes a while.
  const loading = !offline && arrivals === null && near.data?.length !== 0
  useEffect(() => {
    const timer = setTimeout(() => speak(listSpeech()), loading ? 1500 : 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, stop?.id])

  function follow(a: Arrival) {
    if (!stop) return
    onFollow({
      id: -1,
      name: `Chờ xe ${a.route}`,
      destination: a.headsign,
      route: a.route,
      fromStopId: stop.id,
      duration: etaLabel(a),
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
