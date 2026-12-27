import { useEffect, useRef } from 'react'
import { View } from 'react-native'
import { FAVORITE_TRIPS, type Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { interpretChoice } from '@/lib/voice-command'
import { T } from '~/components/ui'
import { speak, usesScreenReader, useSpeechRecognition } from '~/lib/speech'
import { useSavedTrips } from '~/lib/store'
import type { A11yColor } from '~/lib/theme'
import { BackBar, BigRow, MicButton, OpenMicButton, Tile } from './controls'
import { useHeard, useVoiceInput } from './voice-input'

const TILE_COLORS: A11yColor[] = ['yellow', 'green', 'blue', 'orange', 'purple']

export function FavoritesView({ onSelect, onBack }: { onSelect: (trip: Trip) => void; onBack: () => void }) {
  const { hears, speaks } = useVoiceInput()
  const { listening, transcript, start } = useSpeechRecognition()
  const [saved] = useSavedTrips()
  // The built-in trips first, then the ones the rider saved from the voice guide.
  const trips = [...FAVORITE_TRIPS, ...saved]
  const listSpeech = SAY.favorites(trips.map((t) => t.name))
  const mounted = useRef(true)

  function listen() {
    void start((text) => {
      const choice = interpretChoice(text, trips.map((t) => t.name))
      if (typeof choice === 'number') onSelect(trips[choice])
      else speak(SAY.favoriteUnknown(trips.length), { remember: false })
    })
  }

  useHeard((text, certain) => {
    const choice = interpretChoice(text, trips.map((t) => t.name))
    if (choice === null || (certain && choice === 'unknown')) return false
    if (choice === 'unknown') speak(SAY.favoriteUnknown(trips.length), { remember: false })
    else onSelect(trips[choice])
    return true
  })

  useEffect(() => {
    mounted.current = true
    // With TalkBack the rider presses the button: opened by itself, the microphone would hear TalkBack.
    speak(listSpeech, { onEnd: () => mounted.current && !hears && speaks && !usesScreenReader() && listen() })
    return () => {
      mounted.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <View>
      <BackBar title="Lộ trình yêu thích" onBack={onBack} onRepeat={() => speak(listSpeech)} />
      <View style={{ gap: 12 }}>
        {trips.map((trip, i) => (
          <BigRow key={`${trip.id}.${i}`} label={`Số ${i + 1}: ${trip.name}`} onPress={() => onSelect(trip)}>
            <Tile color={TILE_COLORS[i % TILE_COLORS.length]} label={String(i + 1)} />
            <T size={22} weight={800} style={{ flex: 1 }}>
              {trip.name}
            </T>
          </BigRow>
        ))}
      </View>
      <View style={{ marginTop: 24, gap: 12 }}>
        {hears ? <OpenMicButton color="yellow" /> : <MicButton listening={listening} onPress={listen} color="yellow" label="Nói số" />}
        {transcript !== '' && (
          <T size={19} weight={700} style={{ textAlign: 'center' }}>
            Bạn nói: “{transcript}”
          </T>
        )}
      </View>
    </View>
  )
}
