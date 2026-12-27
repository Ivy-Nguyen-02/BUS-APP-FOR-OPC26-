import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { useKeepAwake } from 'expo-keep-awake'
import { BellRing, BusFront, Check, MapPin, QrCode, X } from 'lucide-react-native'
import { arrivalAnnouncement, etaLabel, hasArrived, lineArrivals } from '@/lib/live-arrivals'
import { BoardingPassDialog } from '~/components/boarding-pass-dialog'
import { Button, Card, RouteBadge, T } from '~/components/ui'
import { useBoardingPass } from '~/lib/boarding-pass'
import { useBoarding, type LoadedStation } from '~/lib/hooks'
import { buzz, speak } from '~/lib/speech'
import type { WalkTo } from '@/lib/use-walk-route'
import { C, R } from '~/lib/theme'
import { WalkPanel } from './walk-panel'

export type Tracking = { stationId: string; lineKey: string }

type Props = {
  loaded: LoadedStation
  lineKey: string
  now: number
  walk: WalkTo | null
  onWalk: () => void
  onStop: () => void
  onViewRoute: (route: string) => void
  onAccount: () => void
  /** Changes when the rider may have signed in or out. */
  accountVersion: number
}

type Boarding = 'idle' | 'sending' | 'boarding' | 'cancelling' | 'failed' | 'cancel-failed'

/** Buses this rider said they board. Kept while the panel is closed, so that opening it again does not count them twice. */
const boarded = new Set<string>()

/** Follows one bus line at one stop: says and buzzes when the bus pulls in, and tells the driver who boards. */
export function TrackingPanel({ loaded, lineKey, now, walk, onWalk, onStop, onViewRoute, onAccount, accountVersion }: Props) {
  useKeepAwake()
  const { station } = loaded
  const line = loaded.lines.find((p) => p.key === lineKey)
  const arrival = line ? lineArrivals(line, station.id, now)[0] : undefined
  const boarding = useBoarding(station.id)
  const [saved, setSaved] = useState<{ tripKey: string; state: Boarding } | null>(null)
  const alerted = useRef(new Set<string>())

  const alertKey = arrival && arrival.status !== 'scheduled' ? `${arrival.tripKey}:${arrival.status}` : ''
  useEffect(() => {
    if (!arrival || !alertKey || alerted.current.has(alertKey)) return
    alerted.current.add(alertKey)
    buzz(arrival.status === 'at-stop' ? [300, 120, 300] : 200)
    const message = arrivalAnnouncement(arrival, station.name)
    if (message) speak(message, { remember: false })
    // The key captures everything that should trigger a new alert.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertKey])

  // The answer belongs to one bus; once that bus leaves, the next one starts afresh.
  const route = arrival?.route ?? ''
  const tripKey = arrival?.tripKey ?? ''
  const key = `${station.id}:${tripKey}`
  const state: Boarding = saved?.tripKey === tripKey ? saved.state : boarded.has(key) ? 'boarding' : 'idle'
  const going = state === 'boarding' || state === 'cancelling' || state === 'cancel-failed'
  const qr = useBoardingPass(arrival && going ? { tripKey: key, route, here: hasArrived(arrival), simulated: !loaded.real } : null, accountVersion)
  const qrDialog = qr.pass && qr.open !== null && <BoardingPassDialog pass={qr.pass} route={qr.open} onClose={qr.close} />

  if (!arrival) {
    return (
      <Card style={{ padding: 16, gap: 12 }}>
        {qrDialog}
        <T size={14} color={C.mutedForeground}>
          Hiện chưa có xe {line?.line.route} đón khách tại trạm {station.name}.
        </T>
        <Button label="Đóng" tone="outline" onPress={onStop} />
      </Card>
    )
  }

  const here = arrival.status === 'at-stop'
  const soon = arrival.status === 'approaching'

  async function board() {
    if (state !== 'idle' && state !== 'failed') return
    buzz()
    setSaved({ tripKey, state: 'sending' })
    const ok = await boarding.send(route, tripKey, 'board')
    if (ok) boarded.add(key)
    setSaved({ tripKey, state: ok ? 'boarding' : 'failed' })
  }

  async function cancel() {
    if (state === 'cancelling') return
    buzz()
    setSaved({ tripKey, state: 'cancelling' })
    const ok = await boarding.send(route, tripKey, 'unboard')
    if (ok) boarded.delete(key)
    setSaved({ tripKey, state: ok ? 'idle' : 'cancel-failed' })
  }

  const status =
    state === 'failed'
      ? 'Chưa báo được cho tài xế. Bạn nhấn lại nhé.'
      : state === 'cancel-failed'
        ? 'Chưa huỷ được. Bạn nhấn lại nhé.'
        : going
          ? 'Tài xế biết bạn sẽ lên xe này.'
          : ''

  return (
    <Card style={{ borderWidth: 2, borderColor: here ? C.passenger : soon ? C.amber400 : 'rgba(0,140,69,0.3)', overflow: 'hidden' }}>
      {qrDialog}
      {(here || soon) && (
        <View accessibilityLiveRegion="assertive" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: here ? C.passenger : C.amber400 }}>
          <BellRing size={20} color={here ? C.white : C.amber950} />
          <T weight={700} color={here ? C.white : C.amber950} style={{ flex: 1 }}>
            {here ? 'Xe đã đến trạm – mời bạn lên xe' : 'Xe sắp vào trạm – hãy chuẩn bị'}
          </T>
        </View>
      )}
      <View style={{ padding: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <RouteBadge number={arrival.route} />
              <T size={14} weight={600} color={C.mutedForeground} accessibilityRole="header">
                Đang theo dõi xe
              </T>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <MapPin size={16} color={C.passenger} style={{ marginTop: 3 }} />
              <T weight={600} style={{ flex: 1 }}>
                Trạm {station.name}
              </T>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <BusFront size={16} color={C.mutedForeground} style={{ marginTop: 2 }} />
              <T size={14} color={C.mutedForeground} style={{ flex: 1 }}>
                Xe {arrival.plate} · đi {arrival.headsign}
              </T>
            </View>
          </View>
          <T size={28} weight={800} color={C.passenger}>
            {etaLabel(arrival)}
          </T>
        </View>

        <T size={12} color={C.mutedForeground}>
          {loaded.real ? 'Theo hệ thống xe buýt thành phố, có thể trễ 1–2 phút. Vị trí trên bản đồ là ước tính.' : 'Vị trí và giờ đến là mô phỏng.'}
        </T>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            label={going ? 'Đã báo tài xế' : state === 'sending' ? 'Đang báo…' : 'Lên xe'}
            icon={going ? Check : BusFront}
            tone={going ? 'outline' : undefined}
            onPress={board}
            style={{ flex: 1 }}
          />
          {going && <Button label="Huỷ" icon={X} tone="muted" accessibilityLabel={`Huỷ lên xe ${route}`} onPress={cancel} />}
        </View>
        {status !== '' && (
          <T size={14} color={C.mutedForeground} accessibilityLiveRegion="polite">
            {status}
          </T>
        )}
        {going && qr.pass && <Button label={hasArrived(arrival) ? 'Mở mã QR' : 'Mã QR sẽ tự mở khi xe đến'} icon={QrCode} tone="outline" onPress={() => qr.show(route)} />}
        {going && (qr.status === 'signed-out' || qr.status === 'no-cccd') && (
          <Button label={qr.status === 'signed-out' ? 'Đăng nhập để có mã QR của bạn' : 'Liên kết CCCD để có mã QR của bạn'} icon={QrCode} tone="outline" onPress={onAccount} />
        )}
        <WalkPanel walk={walk} stopName={station.name} onToggle={onWalk} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label={`Xem tuyến ${arrival.route}`} tone="muted" onPress={() => onViewRoute(arrival.route)} style={{ flex: 1 }} />
          <Button label="Dừng theo dõi" tone="muted" onPress={onStop} style={{ flex: 1 }} />
        </View>
      </View>
    </Card>
  )
}
