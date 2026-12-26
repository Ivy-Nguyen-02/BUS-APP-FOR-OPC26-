'use client'

import { useEffect } from 'react'
import { FAVORITE_TRIPS, type Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { useSavedTrips } from '@/lib/persistent-store'
import { speak } from '@/lib/speech'
import { cn } from '@/lib/utils'
import { interpretChoice } from '@/lib/voice-command'
import { BackBar } from './back-bar'
import { A11Y_COLORS, type A11yColor } from './big-button'
import { MicButton } from './mic-button'
import { useHeard, useVoiceInput } from './voice-input'

const TILE_COLORS: A11yColor[] = ['yellow', 'green', 'blue', 'orange', 'purple']

const listSpeech = (trips: Trip[]) => SAY.favorites(trips.map((t) => t.name))

type Props = { onSelect: (trip: Trip) => void; onBack: () => void }

export function FavoritesView({ onSelect, onBack }: Props) {
  const { hears } = useVoiceInput()
  const [saved] = useSavedTrips()
  // The built-in trips first, then the ones the rider saved from the voice guide.
  const trips = [...FAVORITE_TRIPS, ...saved]
  const read = () => speak(hears ? listSpeech(trips) : `${listSpeech(trips)} ${SAY.favoritesByHand}`)

  useHeard((text) => {
    const choice = interpretChoice(text, trips.map((t) => t.name))
    if (choice === null) return false
    if (choice === 'unknown') speak(SAY.favoriteUnknown(trips.length), { remember: false })
    else onSelect(trips[choice])
    return true
  })

  useEffect(() => {
    read()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="flex flex-1 flex-col">
      <BackBar title="Lộ trình yêu thích" onBack={onBack} onRepeat={read} />

      <ol className="flex flex-col gap-3">
        {trips.map((trip, i) => (
          <li key={`${trip.id}.${trip.name}`}>
            <button
              type="button"
              onClick={() => onSelect(trip)}
              aria-label={`Số ${i + 1}: ${trip.name}`}
              className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-white p-3 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
            >
              <span
                className={cn(
                  'flex size-20 shrink-0 items-center justify-center rounded-2xl text-5xl font-extrabold',
                  A11Y_COLORS[TILE_COLORS[i % TILE_COLORS.length]],
                )}
                aria-hidden="true"
              >
                {i + 1}
              </span>
              <span className="text-2xl font-extrabold leading-tight">{trip.name}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="mt-6 flex flex-1 flex-col items-center justify-center gap-3">
        <MicButton color="yellow" />
      </div>
    </div>
  )
}
