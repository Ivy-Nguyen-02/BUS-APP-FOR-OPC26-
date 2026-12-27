import { useEffect, useRef, useState } from 'react'
import { Keyboard, Pressable, TextInput, View } from 'react-native'
import { ArrowLeftRight, ArrowUpDown, BusFront, ChevronDown, ChevronRight, ChevronUp, Clock, Footprints, LocateFixed, MapPin, MapPinCheck, Ticket, type LucideIcon } from 'lucide-react-native'
import type { GuideStep, LatLng } from '@/lib/bus-data'
import { metersLabel, minutesLabel, placeLine, planSteps } from '@/lib/plan-format'
import type { Place, PlanOption, PlanResult } from '@/lib/plan-types'
import type { WalkRoute } from '@/lib/walk'
import { WALK_OF_STEP, walkLabel, withWalks } from '@/lib/walk-steps'
import { Button, Card, Notice, RouteBadge, T } from '~/components/ui'
import { api } from '~/lib/api'
import { useRiderLocation } from '~/lib/location'
import { C, R, text } from '~/lib/theme'
import { Fact } from './routes-tab'
import { WalkSteps } from './walk-panel'

const HERE = 'Vị trí của bạn'
const STEP_ICON: Record<GuideStep['kind'], LucideIcon> = { walk: Footprints, bus: BusFront, transfer: ArrowLeftRight, arrive: MapPinCheck }

/** One end of the trip: the rider's position, a place picked from the list, or words still to look up. */
type End = { text: string; place: Place | null }
export type ShownPlan = { result: PlanResult; option: PlanOption }

function endParams(end: End, key: 'from' | 'to', position: LatLng) {
  if (end.place) return `${key}=${end.place.position.join(',')}&${key}Name=${encodeURIComponent(end.place.name)}`
  const words = end.text.trim()
  if (key === 'from' && (words === '' || words === HERE)) return `from=${position.join(',')}`
  return `${key}q=${encodeURIComponent(words)}`
}

export function PlannerTab({ initialDestination, onShow, walks }: { initialDestination: string; /** Draw this option on the map; null clears it. */ onShow: (plan: ShownPlan | null) => void; /** The ways on foot of the option on the map, as far as they are known. */ walks: (WalkRoute | null)[] }) {
  const { position } = useRiderLocation()
  const [from, setFrom] = useState<End>({ text: HERE, place: null })
  const [to, setTo] = useState<End>({ text: initialDestination, place: null })
  const [state, setState] = useState<{ status: 'idle' | 'loading' | 'done' | 'error'; result?: PlanResult; error?: string }>({ status: 'idle' })
  const [open, setOpen] = useState<string | null>(null)
  const request = useRef(0)

  async function search(fromEnd: End, toEnd: End) {
    if (!toEnd.place && !toEnd.text.trim()) return
    const id = ++request.current
    Keyboard.dismiss()
    setState({ status: 'loading' })
    setOpen(null)
    onShow(null)
    try {
      const res = await api(`/api/plan?${endParams(fromEnd, 'from', position)}&${endParams(toEnd, 'to', position)}`)
      const body = (await res.json()) as PlanResult & { error?: string }
      if (id !== request.current) return
      if (!res.ok) return setState({ status: 'error', error: body.error ?? 'Không tìm được đường. Hãy thử lại.' })
      // The server is only given the name and position of a place that was picked.
      if (toEnd.place) body.to = toEnd.place
      setState({ status: 'done', result: body })
      // Show the suggested option on the map straight away.
      if (body.options[0]) {
        setOpen(body.options[0].id)
        onShow({ result: body, option: body.options[0] })
      }
    } catch {
      if (id === request.current) setState({ status: 'error', error: 'Không kết nối được máy chủ. Hãy thử lại.' })
    }
  }

  // A destination handed over from the search box is looked up at once. Leaving the tab clears the map.
  useEffect(() => {
    if (initialDestination.trim()) void search(from, to)
    return () => {
      request.current = -1
      onShow(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function toggle(result: PlanResult, option: PlanOption) {
    const next = open === option.id ? null : option.id
    setOpen(next)
    onShow(next ? { result, option } : null)
  }

  const result = state.result
  return (
    <View style={{ gap: 18 }}>
      <Card style={{ padding: 16, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, gap: 8 }}>
            <PlaceInput label="Điểm đi" icon={LocateFixed} iconColor={C.sky600} placeholder={HERE} value={from} near={position} onChange={setFrom} />
            <PlaceInput
              label="Điểm đến"
              icon={MapPin}
              iconColor={C.passenger}
              placeholder="Địa chỉ, tên nơi hoặc trạm…"
              value={to}
              near={position}
              onChange={setTo}
              onPick={(place) => void search(from, { text: place.name, place })}
              onSubmit={() => void search(from, to)}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đổi điểm đi và điểm đến"
            onPress={() => {
              setFrom(to.text.trim() ? to : { text: HERE, place: null })
              setTo(from.place || from.text.trim() !== HERE ? from : { text: '', place: null })
            }}
            style={{ width: 48, height: 48, borderRadius: R.full, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}
          >
            <ArrowUpDown size={18} color={C.foreground} />
          </Pressable>
        </View>
        <Button label={state.status === 'loading' ? 'Đang tìm…' : 'Tìm đường'} disabled={state.status === 'loading'} onPress={() => void search(from, to)} />
      </Card>

      {state.status === 'idle' && <Notice>Nhập điểm đến để xem các lộ trình xe buýt phù hợp.</Notice>}
      {state.status === 'loading' && <Notice>Đang tìm lộ trình…</Notice>}
      {state.status === 'error' && <Notice>{state.error ?? ''}</Notice>}
      {state.status === 'done' && result && (
        <View style={{ gap: 12 }}>
          <View>
            <T size={18} weight={700} accessibilityRole="header">
              Lộ trình đến{' '}
              <T size={18} weight={700} color={C.passenger}>
                {result.to.name}
              </T>
            </T>
            <T size={14} color={C.mutedForeground}>
              Từ {result.from.name}
              {placeLine({ ...result.to, stop: undefined }) ? ` · ${placeLine({ ...result.to, stop: undefined })}` : ''}
            </T>
          </View>
          {result.walkOnlyMinutes !== null && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: R.xl2, backgroundColor: C.passengerSoft, paddingHorizontal: 16, paddingVertical: 12 }}>
              <Footprints size={16} color={C.passenger} />
              <T size={14} weight={500} color={C.passenger} style={{ flex: 1 }}>
                Điểm đến ở gần: đi bộ khoảng {minutesLabel(result.walkOnlyMinutes)}.
              </T>
            </View>
          )}
          {result.stopsNearby && result.stopsNearby.length > 0 && (
            <Card style={{ padding: 16, gap: 8 }}>
              <T size={14} weight={600} accessibilityRole="header">
                Trạm gần điểm đến
              </T>
              {result.stopsNearby.map((stop) => (
                <View key={stop.id} accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <MapPin size={16} color={C.passenger} />
                  <View style={{ flex: 1 }}>
                    <T size={14} weight={500} numberOfLines={1}>
                      {stop.name}
                    </T>
                    {stop.street && (
                      <T size={12} color={C.mutedForeground} numberOfLines={1}>
                        {stop.street}
                      </T>
                    )}
                  </View>
                  <T size={12} color={C.mutedForeground}>
                    {metersLabel(stop.meters)}
                  </T>
                </View>
              ))}
            </Card>
          )}
          {result.options.length === 0 && <Notice>{result.message ?? 'Chưa có xe buýt phù hợp.'}</Notice>}
          {result.options.map((option, i) => (
            <OptionCard key={option.id} walks={open === option.id ? walks : []} option={option} destination={result.to.name} suggested={i === 0} expanded={open === option.id} onToggle={() => toggle(result, option)} />
          ))}
          <T size={12} color={C.mutedForeground}>
            Thời gian là ước tính từ khoảng cách và giãn cách chuyến của tuyến, chưa tính kẹt xe. Giá vé là vé lượt cả tuyến.
          </T>
        </View>
      )}
    </View>
  )
}

function OptionCard({ option, walks, destination, suggested, expanded, onToggle }: { option: PlanOption; walks: (WalkRoute | null)[]; destination: string; suggested: boolean; expanded: boolean; onToggle: () => void }) {
  const fare = option.fareVnd === null ? 'Chưa có giá vé' : `${String(option.fareVnd).replace(/\B(?=(\d{3})+$)/g, '.')}đ`
  const change = option.legs.length === 1 ? 'Không chuyển tuyến' : '1 lần chuyển tuyến'
  const Chevron = expanded ? ChevronUp : ChevronDown
  return (
    <Card style={expanded && { borderColor: C.passenger, borderWidth: 2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${suggested ? 'Đề xuất: ' : ''}xe ${option.legs.map((l) => l.route).join(', rồi xe ')}, ${minutesLabel(option.totalMinutes)}, ${option.walkMinutes} phút đi bộ, ${fare}, ${change}`}
        onPress={onToggle}
        style={{ padding: 16, gap: 10 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <Footprints size={16} color={C.mutedForeground} />
            {option.legs.map((leg) => (
              <View key={`${leg.route}.${leg.from.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <ChevronRight size={14} color={C.mutedForeground} />
                <RouteBadge number={leg.route} />
              </View>
            ))}
            <ChevronRight size={14} color={C.mutedForeground} />
            <Footprints size={16} color={C.mutedForeground} />
          </View>
          <T size={20} weight={700}>
            {minutesLabel(option.totalMinutes)}
          </T>
          <Chevron size={16} color={C.mutedForeground} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 4 }}>
          <Fact icon={Footprints} label={`${option.walkMinutes} phút đi bộ`} />
          <Fact icon={Ticket} label={fare} />
          <Fact icon={Clock} label={change} />
          {suggested && (
            <View style={{ borderRadius: R.full, backgroundColor: C.passengerSoft, paddingHorizontal: 8, paddingVertical: 2 }}>
              <T size={12} weight={600} color={C.passenger}>
                Đề xuất
              </T>
            </View>
          )}
        </View>
      </Pressable>
      {expanded && (
        <View style={{ borderTopWidth: 1, borderColor: C.border, padding: 16, gap: 12 }}>
          {planSteps(withWalks(option, walks), destination, { streets: true }).map((step, i) => {
            const Icon = STEP_ICON[step.kind]
            const bus = step.kind === 'bus'
            const walkIndex = WALK_OF_STEP[step.kind]
            const way = walkIndex === null ? null : walks[walkIndex]
            return (
              <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ width: 32, height: 32, borderRadius: R.full, alignItems: 'center', justifyContent: 'center', backgroundColor: bus ? C.passenger : C.passengerSoft }}>
                  <Icon size={16} color={bus ? C.white : C.passenger} />
                </View>
                <View style={{ flex: 1, paddingTop: 6 }}>
                  <T size={14}>{step.text}</T>
                  {way && <WalkDetails way={way} destination={walkIndex === 2 ? destination : `trạm ${option.legs[walkIndex ?? 0]?.from.name}`} />}
                </View>
              </View>
            )
          })}
          <T size={12} color={C.mutedForeground}>
            {option.legs.map((leg) => `Xe ${leg.route}: chờ khoảng ${leg.waitMinutes} phút, đi khoảng ${leg.rideMinutes} phút`).join(' · ')}
          </T>
        </View>
      )}
    </Card>
  )
}

/** The turns of a walk, opened with a tap. */
function WalkDetails({ way, destination }: { way: WalkRoute; destination: string }) {
  const [open, setOpen] = useState(false)
  const Chevron = open ? ChevronUp : ChevronDown
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <T size={14} weight={600} color={C.passenger} style={{ flexShrink: 1 }}>
          Chỉ đường đi bộ: {walkLabel(way.meters)}
        </T>
        <Chevron size={16} color={C.passenger} />
      </Pressable>
      {open && <WalkSteps route={way} destination={destination} />}
    </View>
  )
}

type PlaceInputProps = {
  label: string
  icon: LucideIcon
  iconColor: string
  placeholder: string
  value: End
  near: LatLng
  onChange: (end: End) => void
  /** Called when a suggestion is chosen, after onChange. */
  onPick?: (place: Place) => void
  onSubmit?: () => void
}

/** A text field that suggests places, addresses and stops while the rider types. */
function PlaceInput({ label, icon: Icon, iconColor, placeholder, value, near, onChange, onPick, onSubmit }: PlaceInputProps) {
  const [suggestions, setSuggestions] = useState<{ for: string; places: Place[] }>({ for: '', places: [] })
  const [focused, setFocused] = useState(false)
  const words = value.text.trim()
  const wanted = focused && !value.place && words.length >= 2 && words !== HERE
  const nearKey = near.join(',')

  useEffect(() => {
    if (!wanted) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api(`/api/places?q=${encodeURIComponent(words)}&near=${nearKey}`, { signal: controller.signal })
        .then((res) => (res.ok ? (res.json() as Promise<Place[]>) : []))
        .then((places) => !controller.signal.aborted && setSuggestions({ for: words, places }))
        .catch(() => {})
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [wanted, words, nearKey])

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: R.lg, backgroundColor: C.muted, paddingHorizontal: 12 }}>
        <Icon size={16} color={iconColor} />
        <TextInput
          accessibilityLabel={label}
          value={value.text}
          placeholder={placeholder}
          placeholderTextColor={C.mutedForeground}
          selectTextOnFocus={value.text === HERE}
          onChangeText={(next) => onChange({ text: next, place: null })}
          onFocus={() => setFocused(true)}
          // Leave time for a tap on a suggestion to register before the list closes.
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onSubmitEditing={onSubmit}
          returnKeyType={onSubmit ? 'search' : 'done'}
          style={[text(15), { lineHeight: undefined, flex: 1, minHeight: 48 }]}
        />
      </View>
      {wanted && suggestions.places.length > 0 && words.startsWith(suggestions.for.slice(0, 2)) && (
        <Card style={{ marginTop: 6, paddingVertical: 4, borderRadius: R.xl }}>
          {suggestions.places.map((place) => (
            <Pressable
              key={`${place.name}.${place.kind}.${place.position.join(',')}`}
              accessibilityRole="button"
              accessibilityLabel={`Chọn ${place.name}, ${placeLine(place)}`}
              onPress={() => {
                onChange({ text: place.name, place })
                setFocused(false)
                onPick?.(place)
              }}
              style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: pressed ? C.muted : C.white })}
            >
              <MapPin size={16} color={C.passenger} />
              <View style={{ flex: 1 }}>
                <T size={14} weight={500} numberOfLines={1}>
                  {place.name}
                </T>
                <T size={12} color={C.mutedForeground} numberOfLines={2}>
                  {placeLine(place)}
                </T>
              </View>
            </Pressable>
          ))}
        </Card>
      )}
    </View>
  )
}
