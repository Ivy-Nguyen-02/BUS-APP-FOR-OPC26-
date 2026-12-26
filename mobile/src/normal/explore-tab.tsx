import { useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { Briefcase, ChevronRight, GraduationCap, House, LocateFixed, MapPin, Search, Users } from 'lucide-react-native'
import { etaLabel, stationArrivals } from '@/lib/live-arrivals'
import type { LiveSnapshot } from '@/lib/live-types'
import { metersLabel } from '@/lib/plan-format'
import type { NearStop } from '@/lib/plan-types'
import { Button, Card, Notice, RouteBadge, T } from '~/components/ui'
import type { LoadedStation } from '~/lib/hooks'
import { useRiderLocation } from '~/lib/location'
import { C, R, text } from '~/lib/theme'
import type { Tracking } from './tracking-panel'

const QUICK_PLACES = [
  { label: 'Nhà', icon: House, destination: 'Bến xe buýt Quận 8' },
  { label: 'Trường học', icon: GraduationCap, destination: 'Bến xe buýt Khu A - Đại học Quốc gia' },
  { label: 'Công ty', icon: Briefcase, destination: 'Ngã ba Hàng Xanh' },
]
const MAX_ARRIVALS = 4

function greeting(now: number) {
  const hour = new Date(now).getHours()
  return hour < 11 ? 'Chào buổi sáng' : hour < 14 ? 'Chào buổi trưa' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối'
}

type Props = {
  live: LiveSnapshot | null
  now: number
  near: { data: NearStop[] | null; failed: boolean; retry: () => void }
  stations: Record<string, LoadedStation>
  stationsFailed: boolean
  onRetryStations: () => void
  onPlan: (destination: string) => void
  onTrack: (tracking: Tracking) => void
  onEditServer: () => void
}

export function ExploreTab({ live, now, near, stations, stationsFailed, onRetryStations, onPlan, onTrack, onEditServer }: Props) {
  const [query, setQuery] = useState('')
  const location = useRiderLocation()

  return (
    <>
      <View>
        <T size={14} weight={500} color={C.mutedForeground}>
          {greeting(now)}
        </T>
        <T size={26} weight={800} accessibilityRole="header">
          Hôm nay bạn đi đâu?
        </T>
      </View>

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, paddingLeft: 16 }}>
        <Search size={20} color={C.mutedForeground} />
        <TextInput
          accessibilityLabel="Bạn muốn đi đâu?"
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => onPlan(query.trim())}
          returnKeyType="search"
          placeholder="Bạn muốn đi đâu?"
          placeholderTextColor={C.mutedForeground}
          style={[text(16), { lineHeight: undefined, flex: 1, minHeight: 48 }]}
        />
        <Button label="Tìm" onPress={() => onPlan(query.trim())} />
      </Card>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16, flexGrow: 0 }}>
        {QUICK_PLACES.map((place) => (
          <Pressable
            key={place.label}
            accessibilityRole="button"
            accessibilityLabel={`${place.label}: tìm đường đến ${place.destination}`}
            onPress={() => onPlan(place.destination)}
            style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: R.full, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 16 }}
          >
            <place.icon size={16} color={C.passenger} />
            <T size={14} weight={500}>
              {place.label}
            </T>
          </Pressable>
        ))}
      </ScrollView>

      <View style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <T size={18} weight={700} accessibilityRole="header">
            Trạm gần bạn
          </T>
          <T size={14} color={C.mutedForeground}>
            Chạm vào một xe để theo dõi vị trí và nhận báo khi xe đến.
          </T>
        </View>

        {location.source === 'sample' && !location.locating && (
          <Card style={{ padding: 14, gap: 10 }}>
            <T size={14}>Chưa có vị trí của bạn. Đang dùng vị trí mẫu gần ĐH Bách Khoa.</T>
            <Button label="Dùng vị trí của tôi" icon={LocateFixed} tone="outline" onPress={location.useGps} />
          </Card>
        )}

        {near.failed ? (
          <Notice action="Thử lại" onAction={near.retry}>
            Không kết nối được máy chủ. Hãy kiểm tra mạng.
          </Notice>
        ) : near.data === null ? (
          <Notice>{location.locating ? 'Đang tìm vị trí của bạn…' : 'Đang tìm trạm gần bạn…'}</Notice>
        ) : near.data.length === 0 ? (
          <Notice action="Dùng vị trí mẫu (ĐH Bách Khoa)" onAction={location.useSample}>
            Không có trạm xe buýt TP.HCM nào trong vòng 5 km quanh bạn.
          </Notice>
        ) : (
          near.data.map((stop) => {
            const waiting = live?.stops[stop.id]?.waiting
            const loaded = stations[stop.id]
            const arrivals = loaded ? stationArrivals(loaded.lines, stop.id, now).slice(0, MAX_ARRIVALS) : null
            return (
              <Card key={stop.id} style={{ padding: 16, gap: 12 }}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ width: 36, height: 36, borderRadius: R.full, backgroundColor: C.passengerSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <MapPin size={16} color={C.passenger} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T weight={600}>{stop.name}</T>
                    <T size={14} color={C.mutedForeground}>
                      {stop.street ? `${stop.street} · ` : ''}cách {metersLabel(stop.meters)}
                    </T>
                  </View>
                  {waiting !== undefined && (
                    <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: R.full, backgroundColor: C.muted, paddingHorizontal: 10, paddingVertical: 4 }}>
                      <Users size={14} color={C.mutedForeground} />
                      <T size={12} weight={500} color={C.mutedForeground}>
                        {waiting} đang chờ
                      </T>
                    </View>
                  )}
                </View>
                <View style={{ borderRadius: R.lg, backgroundColor: C.muted, overflow: 'hidden' }}>
                  {arrivals === null ? (
                    stationsFailed ? (
                      <Button label="Chưa tải được. Thử lại" tone="muted" onPress={onRetryStations} />
                    ) : (
                      <T size={14} color={C.mutedForeground} style={{ padding: 12 }}>
                        Đang tải xe sắp đến…
                      </T>
                    )
                  ) : arrivals.length === 0 ? (
                    <T size={14} color={C.mutedForeground} style={{ padding: 12 }}>
                      Chưa có tuyến nào đón khách tại trạm này.
                    </T>
                  ) : (
                    arrivals.map((a, i) => (
                      <Pressable
                        key={a.lineKey}
                        accessibilityRole="button"
                        accessibilityLabel={`Xe ${a.route} đi ${a.headsign}, ${etaLabel(a)}. Chạm để theo dõi.`}
                        onPress={() => onTrack({ stationId: stop.id, lineKey: a.lineKey })}
                        style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: C.border, opacity: pressed ? 0.7 : 1 })}
                      >
                        <RouteBadge number={a.route} />
                        <T size={14} color={C.mutedForeground} numberOfLines={1} style={{ flex: 1 }}>
                          Đi {a.headsign}
                        </T>
                        <T size={18} weight={700} color={a.status === 'scheduled' ? C.passenger : C.amber600}>
                          {etaLabel(a)}
                        </T>
                        <ChevronRight size={16} color={C.mutedForeground} />
                      </Pressable>
                    ))
                  )}
                </View>
                {loaded && (
                  <T size={12} color={C.mutedForeground}>
                    {loaded.real ? 'Giờ đến thật, theo hệ thống xe buýt thành phố.' : 'Giờ đến mô phỏng: chưa có dữ liệu xe thật tại trạm này.'}
                  </T>
                )}
              </Card>
            )
          })
        )}
      </View>

      <View style={{ gap: 4 }}>
        <T size={12} color={C.mutedForeground}>
          Tuyến và trạm lấy từ dữ liệu xe buýt thành phố.
        </T>
        <Pressable accessibilityRole="button" onPress={onEditServer} style={{ minHeight: 48, justifyContent: 'center' }}>
          <T size={13} weight={600} color={C.passenger}>
            Đổi địa chỉ máy chủ
          </T>
        </Pressable>
      </View>
    </>
  )
}
