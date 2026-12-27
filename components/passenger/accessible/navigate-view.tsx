'use client'

import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { SAY } from '@/lib/guide-script'
import { speak } from '@/lib/speech'
import { BackBar } from './back-bar'
import { MicButton } from './mic-button'
import { useVoiceInput } from './voice-input'

type Props = {
  /** Asks for a place near the rider's home, to be remembered. */
  home: boolean
  /** Looks the place up and opens the trip, or says why there is none and returns that sentence. */
  onSearch: (place: string) => Promise<string | null>
  onBack: () => void
}

export function NavigateView({ home, onSearch, onBack }: Props) {
  const { hears } = useVoiceInput()
  const [typed, setTyped] = useState('')
  const [notFound, setNotFound] = useState<string | null>(null)

  async function search(place: string) {
    setNotFound(null)
    setNotFound(await onSearch(place))
  }

  // The microphone is on already, so the answer is heard as soon as the question has been read.
  const ask = () => (hears ? speak(home ? SAY.homeAsk : SAY.whereToOpen, { asks: 'place' }) : speak(home ? SAY.homeAskByHand : SAY.whereToByHand))

  useEffect(() => {
    ask()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home])

  return (
    <div className="flex flex-1 flex-col">
      <BackBar title={home ? 'Nhà của bạn' : 'Dẫn đường'} onBack={onBack} onRepeat={() => ask()} />

      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        <MicButton color="blue" />
        {notFound && (
          <p className="text-center text-xl font-bold text-a11y-red" role="alert">
            {notFound}
          </p>
        )}
      </div>

      {/* Always there: the microphone may be refused, or the place too noisy. */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (typed.trim()) void search(typed)
        }}
        className="mt-6 flex gap-3"
      >
        <label htmlFor="a11y-destination" className="sr-only">
          Hoặc nhập nơi muốn đến
        </label>
        <input
          id="a11y-destination"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Hoặc nhập địa chỉ, tên nơi"
          className="h-16 min-w-0 flex-1 rounded-2xl border-4 border-foreground px-4 text-xl font-semibold outline-none focus:ring-8 focus:ring-a11y-blue/30"
        />
        <button
          type="submit"
          aria-label="Tìm đường"
          className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-a11y-blue text-white focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-a11y-blue/40"
        >
          <Search className="size-9" strokeWidth={2.6} aria-hidden="true" />
        </button>
      </form>
    </div>
  )
}
