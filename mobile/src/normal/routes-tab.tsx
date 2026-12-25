import { useMemo, useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { Clock, Search, Star, Ticket, Timer, type LucideIcon } from 'lucide-react-native'
import type { BusRoute } from '@/lib/bus-data'
import { Button, Card, Notice, RouteBadge, T } from '~/components/ui'
import { useApi } from '~/lib/hooks'
import { useFavoriteRoutes } from '~/lib/store'
import { C, text } from '~/lib/theme'

/** Rows shown at first: 177 cards at once are slow to draw on a cheap phone. */
const PAGE = 25

type Props = { selectedRoute: string | null; onSelectRoute: (route: string) => void; onlyFavorites?: boolean }

export function RoutesTab({ selectedRoute, onSelectRoute, onlyFavorites }: Props) {
  const all = useApi<BusRoute[]>('/api/routes')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [favorites, setFavorites] = useFavoriteRoutes()

  const wanted = query.trim().toLowerCase()
  const routes = useMemo(
    () => (all.data ?? []).filter((r) => (!onlyFavorites || favorites.includes(r.number)) && (!wanted || r.number.toLowerCase().includes(wanted) || r.name.toLowerCase().includes(wanted))),
    [all.data, onlyFavorites, favorites, wanted],
  )

  return (
    <View style={{ gap: 14 }}>
      {onlyFavorites ? (
        <T size={18} weight={700} accessibilityRole="header">
          Tuyến yêu thích
        </T>
      ) : (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
          <Search size={20} color={C.mutedForeground} />
          <TextInput
            accessibilityLabel="Tìm tuyến xe"
            value={query}
            onChangeText={(next) => {
              setQuery(next)
              setShown(PAGE)
            }}
            placeholder="Tìm số tuyến hoặc tên tuyến"
            placeholderTextColor={C.mutedForeground}
            style={[text(16), { lineHeight: undefined, flex: 1, minHeight: 50 }]}
          />
        </Card>
      )}

      {all.failed ? (
        <Notice action="Thử lại" onAction={all.retry}>
          Không tải được danh sách tuyến. Hãy kiểm tra mạng.
        </Notice>
      ) : all.data === null ? (
        <Notice>Đang tải danh sách tuyến…</Notice>
      ) : routes.length === 0 ? (
        <Notice>{onlyFavorites ? 'Bạn chưa có tuyến yêu thích. Nhấn biểu tượng ngôi sao ở mục Tuyến xe để lưu.' : 'Không tìm thấy tuyến phù hợp.'}</Notice>
      ) : (
        routes.slice(0, shown).map((route) => {
          const favorite = favorites.includes(route.number)
          const selected = selectedRoute === route.number
          return (
            <Card key={route.number} style={{ flexDirection: 'row', ...(selected && { borderColor: C.passenger, borderWidth: 2 }) }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`Tuyến ${route.number}, ${route.name}. Giờ chạy ${route.hours}. Giãn cách ${route.frequency}. Giá vé ${route.fare}.`}
                onPress={() => onSelectRoute(route.number)}
                style={{ flex: 1, flexDirection: 'row', gap: 12, padding: 16, paddingRight: 4 }}
              >
                <RouteBadge number={route.number} large />
                <View style={{ flex: 1, gap: 6 }}>
                  <T weight={600}>{route.name}</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 }}>
                    <Fact icon={Clock} label={route.hours} />
                    <Fact icon={Timer} label={route.frequency} />
                    <Fact icon={Ticket} label={route.fare} />
                  </View>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: favorite }}
                accessibilityLabel={favorite ? `Bỏ yêu thích tuyến ${route.number}` : `Yêu thích tuyến ${route.number}`}
                onPress={() => setFavorites(favorite ? favorites.filter((n) => n !== route.number) : [...favorites, route.number])}
                style={{ width: 52, alignItems: 'center', justifyContent: 'center' }}
              >
                <Star size={20} color={favorite ? C.amber400 : C.mutedForeground} fill={favorite ? C.amber400 : 'none'} />
              </Pressable>
            </Card>
          )
        })
      )}
      {routes.length > shown && <Button label={`Xem thêm (còn ${routes.length - shown} tuyến)`} tone="outline" onPress={() => setShown(shown + PAGE)} />}
    </View>
  )
}

export function Fact({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon size={14} color={C.mutedForeground} />
      <T size={13} color={C.mutedForeground}>
        {label}
      </T>
    </View>
  )
}
