import { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { useKeepAwake } from 'expo-keep-awake'
import { BellRing, BusFront, Check, MapPin, X, type LucideIcon } from 'lucide-react-native'
import { arrivalAnnouncement, etaLabel, lineArrivals } from '@/lib/live-arrivals'
import { Button, Card, RouteBadge, T } from '~/components/ui'
import { useBoarding, type LoadedStation } from '~/lib/hooks'
import { buzz, speak } from '~/lib/speech'
import { C, R } from '~/lib/theme'

export type Tracking = { stationId: string; lineKey: string }

type Props = {
  loaded: LoadedStation
  lineKey: string
  now: number
  onStop: () => void
  onViewRoute: (route: string) => void
}

type Choice = { tripKey: string; value: 'board' | 'skip'; sent: boolean | null }

/** Follows one bus line at one stop: says and buzzes when the bus pulls in, and tells the driver who boards. */
export function TrackingPanel({ loaded, lineKey, now, onStop, onViewRoute }: Props) {
  useKeepAwake()
  const { station } = loaded
  const line = loaded.lines.find((p) => p.key === lineKey)
  const arrival = line ? lineArrivals(line, station.id, now)[0] : undefined
  const boarding = useBoarding(station.id)
  const [saved, setSaved] = useState<Choice | null>(null)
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

  if (!arrival) {
    return (
      <Card style={{ padding: 16, gap: 12 }}>
        <T size={14} color={C.mutedForeground}>
          Hiện chưa có xe {line?.line.route} đón khách tại trạm {station.name}.
        </T>
        <Button label="Đóng" tone="outline" onPress={onStop} />
      </Card>
    )
  }

  // A choice belongs to one bus; once that bus leaves, the next one starts unanswered.
  const choice = saved?.tripKey === arrival.tripKey ? saved : null
  const here = arrival.status === 'at-stop'
  const soon = arrival.status === 'approaching'

  async function choose(value: Choice['value']) {
    if (!arrival || choice?.value === value) return
    buzz()
    const { route, tripKey } = arrival
    const wasBoarding = choice?.value === 'board'
    setSaved({ tripKey, value, sent: null })
    const sent = value === 'board' ? await boarding.send(route, tripKey, 'board') : wasBoarding ? await boarding.send(route, tripKey, 'unboard') : true
    setSaved((current) => (current?.tripKey === tripKey && current.value === value ? { ...current, sent } : current))
  }

  const status = !choice
    ? ''
    : choice.value === 'skip'
      ? 'Đã xác nhận: bạn không lên xe này.'
      : choice.sent === null
        ? 'Đang báo tài xế…'
        : choice.sent
          ? 'Đã báo tài xế: bạn sẽ lên xe này.'
          : 'Chưa báo được cho tài xế. Hãy kiểm tra mạng.'

  return (
    <Card style={{ borderWidth: 2, borderColor: here ? C.passenger : soon ? C.amber400 : 'rgba(0,140,69,0.3)', overflow: 'hidden' }}>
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

        <T size={14} weight={600}>
          Bạn có lên xe này không?
        </T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <ChoiceButton label="Lên xe" icon={Check} selected={choice?.value === 'board'} color={C.passenger} idle={C.passenger} onPress={() => choose('board')} />
          <ChoiceButton label="Không lên" icon={X} selected={choice?.value === 'skip'} color={C.foreground} idle={C.foreground} onPress={() => choose('skip')} />
        </View>
        {status !== '' && (
          <T size={14} color={C.mutedForeground} accessibilityLiveRegion="polite">
            {status}
          </T>
        )}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label={`Xem tuyến ${arrival.route}`} tone="muted" onPress={() => onViewRoute(arrival.route)} style={{ flex: 1 }} />
          <Button label="Dừng theo dõi" tone="muted" onPress={onStop} style={{ flex: 1 }} />
        </View>
      </View>
    </Card>
  )
}

function ChoiceButton({ label, icon: Icon, selected, color, idle, onPress }: { label: string; icon: LucideIcon; selected: boolean; color: string; idle: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({ flex: 1, minHeight: 56, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: R.xl, borderWidth: 2, borderColor: selected ? color : C.border, backgroundColor: selected ? color : C.white, transform: [{ scale: pressed ? 0.97 : 1 }] })}
    >
      <Icon size={20} strokeWidth={3} color={selected ? C.white : idle} />
      <T weight={700} color={selected ? C.white : idle}>
        {label}
      </T>
    </Pressable>
  )
}
