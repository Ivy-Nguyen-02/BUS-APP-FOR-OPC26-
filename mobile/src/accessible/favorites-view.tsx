import { useEffect, useRef } from 'react'
import { View } from 'react-native'
import { FAVORITE_TRIPS, type Trip } from '@/lib/bus-data'
import { parseSpokenNumber } from '@/lib/speech-text'
import { T } from '~/components/ui'
import { speak, useSpeechRecognition } from '~/lib/speech'
import { useSavedTrips } from '~/lib/store'
import type { A11yColor } from '~/lib/theme'
import { BackBar, BigRow, MicButton, Tile } from './controls'

const TILE_COLORS: A11yColor[] = ['yellow', 'green', 'blue', 'orange', 'purple']

export function FavoritesView({ onSelect, onBack }: { onSelect: (trip: Trip) => void; onBack: () => void }) {
  const { listening, transcript, start } = useSpeechRecognition()
  const [saved] = useSavedTrips()
  // The built-in trips first, then the ones the rider saved from the voice guide.
  const trips = [...FAVORITE_TRIPS, ...saved]
  const listSpeech = `Lộ trình yêu thích. ${trips.map((t, i) => `Số ${i + 1}: ${t.name}`).join('. ')}. Hãy nói số lộ trình bạn muốn đi.`
  const mounted = useRef(true)

  function listen() {
    void start((text) => {
      const n = parseSpokenNumber(text)
      const trip = n ? trips[n - 1] : undefined
      if (trip) onSelect(trip)
      else speak(`Không nhận ra số. Bạn có ${trips.length} lộ trình, hãy nhấn micro và nói lại.`)
    })
  }

  useEffect(() => {
    mounted.current = true
    speak(listSpeech, { onEnd: () => mounted.current && listen() })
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
        <MicButton listening={listening} onPress={listen} color="yellow" label="Nói số" />
        {transcript !== '' && (
          <T size={19} weight={700} style={{ textAlign: 'center' }}>
            Bạn nói: “{transcript}”
          </T>
        )}
      </View>
    </View>
  )
}
