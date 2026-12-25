import { View } from 'react-native'
import { ArrowLeftRight, BusFront, Footprints, Heart, MapPinCheck, type LucideIcon } from 'lucide-react-native'
import { tripToSpeech, type GuideStep, type Trip } from '@/lib/bus-data'
import { T } from '~/components/ui'
import { speak } from '~/lib/speech'
import { useSavedTrips } from '~/lib/store'
import { C, R, type A11yColor } from '~/lib/theme'
import { sameTrip } from '~/lib/trips'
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

  function toggleSaved() {
    if (isSaved) {
      setSaved(saved.filter((t) => !sameTrip(t, trip)))
      speak('Đã bỏ lộ trình này khỏi yêu thích.')
    } else if (saved.length >= MAX_SAVED) {
      speak(`Bạn đã lưu ${MAX_SAVED} lộ trình. Hãy bỏ bớt một lộ trình trước khi lưu thêm.`)
    } else {
      setSaved([...saved, trip])
      speak(`Đã lưu ${trip.name} vào lộ trình yêu thích.`)
    }
  }

  return (
    <View>
      <BackBar title={trip.name} onBack={onBack} onRepeat={() => speak(tripToSpeech(trip))} />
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
            <T size={26} weight={800} color={C.white}>
              {trip.duration}
            </T>
          </View>
        </View>

        {trip.legs?.length ? <JourneyGuide trip={trip} /> : null}
        <AssistanceRequest trip={trip} />

        <T size={23} weight={800} accessibilityRole="header">
          Các bước
        </T>
        <View style={{ gap: 12 }}>
          {trip.steps.map((step, i) => (
            <BigRow key={i} label={`Bước ${i + 1}: ${step.text}`} onPress={() => speak(`Bước ${i + 1}: ${step.text}`)}>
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
