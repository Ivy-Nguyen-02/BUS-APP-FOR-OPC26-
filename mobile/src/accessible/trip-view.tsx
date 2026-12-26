import { useRef, useState } from 'react'
import { View } from 'react-native'
import { ArrowLeftRight, BusFront, Footprints, Heart, MapPinCheck, type LucideIcon } from 'lucide-react-native'
import { type GuideStep, type Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { T } from '~/components/ui'
import { speak } from '~/lib/speech'
import { useSavedTrips } from '~/lib/store'
import { C, R, type A11yColor } from '~/lib/theme'
import { sameTrip } from '~/lib/trips'
import type { HelpControls, Pickup } from '@/lib/use-assistance'
import { AssistanceRequest } from './assistance-request'
import { BackBar, BigRow, Tile } from './controls'
import { JourneyGuide } from './journey-guide'

const STEP_STYLE: Record<GuideStep['kind'], { icon: LucideIcon; color: A11yColor }> = {
  walk: { icon: Footprints, color: 'green' },
  bus: { icon: BusFront, color: 'blue' },
  transfer: { icon: ArrowLeftRight, color: 'orange' },
  arrive: { icon: MapPinCheck, color: 'red' },
}
const MAX_SAVED = 7

export function TripView({ trip, onBack }: { trip: Trip; onBack: () => void }) {
  const [saved, setSaved] = useSavedTrips()
  const isSaved = saved.some((t) => sameTrip(t, trip))
  // Trips found by voice can be kept; the built-in favourites and "wait for this bus" cannot.
  const canSave = trip.id === -1 && Boolean(trip.legs?.at(-1)?.toStopId)

  // The guide knows which bus is waited for, and speaks when nothing else is being said or asked.
  const guided = Boolean(trip.legs?.length)
  const [pickup, setPickup] = useState<Pickup | null>(null)
  const [news, setNews] = useState<string | null>(null)
  const help = useRef<HelpControls | null>(null)

  function toggleSaved() {
    if (isSaved) {
      setSaved(saved.filter((t) => !sameTrip(t, trip)))
      speak(SAY.favoriteRemoved)
    } else if (saved.length >= MAX_SAVED) {
      speak(SAY.favoritesFull(MAX_SAVED))
    } else {
      setSaved([...saved, trip])
      speak(SAY.favoriteSaved(trip.name))
    }
  }

  return (
    <View>
      <BackBar title={trip.name} onBack={onBack} onRepeat={() => speak(SAY.trip(trip))} />
      <View style={{ gap: 16 }}>
        <View accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: R.xl3, backgroundColor: C.blue, padding: 16 }}>
          <View style={{ minWidth: 76, minHeight: 76, borderRadius: R.xl2, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 }}>
            <T size={40} weight={800} color={C.blue} maxFontSizeMultiplier={1.2}>
              {trip.route}
            </T>
          </View>
          <View style={{ flex: 1 }}>
            <T size={19} weight={700} color={C.white}>
              Xe buýt số {trip.route}
            </T>
            {/* Without a destination it is the wait when the bus was chosen; the guide below counts it down. */}
            {(!guided || trip.legs?.at(-1)?.toStopId) && (
              <T size={26} weight={800} color={C.white}>
                {trip.duration}
              </T>
            )}
          </View>
        </View>

        {trip.legs?.length ? <JourneyGuide key={`${trip.name}.${trip.fromStopId}`} trip={trip} news={news} onNewsSaid={() => setNews(null)} onPickup={setPickup} help={help} /> : null}
        <AssistanceRequest pickup={guided ? pickup : { stopId: trip.fromStopId, route: trip.route, missed: 0 }} controls={help} onNews={guided ? setNews : speak} />

        <T size={23} weight={800} accessibilityRole="header">
          Các bước
        </T>
        <View style={{ gap: 12 }}>
          {trip.steps.map((step, i) => (
            <BigRow key={i} label={`Bước ${i + 1}: ${step.text}`} onPress={() => speak(step.text)}>
              <Tile {...STEP_STYLE[step.kind]} />
              <T size={19} weight={700} style={{ flex: 1 }}>
                {step.text}
              </T>
            </BigRow>
          ))}
        </View>

        {canSave && (
          <BigRow bg={isSaved ? C.yellow : C.white} selected={isSaved} label={isSaved ? 'Đã lưu. Chạm để bỏ khỏi yêu thích' : 'Lưu vào yêu thích'} onPress={toggleSaved}>
            <Heart size={46} strokeWidth={2.4} color={C.foreground} fill={isSaved ? C.foreground : 'none'} />
            <T size={22} weight={800} style={{ flex: 1 }}>
              {isSaved ? 'Đã lưu. Chạm để bỏ khỏi yêu thích' : 'Lưu vào yêu thích'}
            </T>
          </BigRow>
        )}
      </View>
    </View>
  )
}
