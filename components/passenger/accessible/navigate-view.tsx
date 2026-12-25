'use client'

import { useState } from 'react'
import { Search } from 'lucide-react'
import { KNOWN_DESTINATIONS, type Trip } from '@/lib/bus-data'
import { findTripTo } from '@/lib/plan-client'
import { speak, useSpeechRecognition } from '@/lib/speech'
import { BackBar } from './back-bar'
import { MicButton } from './mic-button'

const INTRO = 'Dẫn đường. Nhấn nút micro lớn ở giữa màn hình, sau đó nói tên nơi bạn muốn đến.'

type Props = { onFound: (trip: Trip) => void; onBack: () => void }

export function NavigateView({ onFound, onBack }: Props) {
  const { supported, listening, transcript, start } = useSpeechRecognition()
  const [typed, setTyped] = useState('')
  const [notFound, setNotFound] = useState<string | null>(null)

  async function search(place: string) {
    setNotFound(null)
    speak(`Đang tìm đường đến ${place.trim()}.`, { remember: false })
    const trip = await findTripTo(place)
    if (trip) return onFound(trip)
    // No route is made up for a place the guide does not know.
    const message = `Chưa tìm được lộ trình đến ${place.trim()}. Hãy thử tên một trạm, bến xe, trường, bệnh viện hoặc chợ, ví dụ: ${KNOWN_DESTINATIONS.join(', ')}.`
    setNotFound(message)
    speak(message)
  }

  function listen() {
    setNotFound(null)
    const ok = start((text) => {
      if (text.trim()) void search(text)
      else speak('Không nghe rõ. Hãy nhấn micro và nói lại.')
    })
    if (!ok) speak('Trình duyệt này chưa hỗ trợ nhận giọng nói. Hãy nhờ người bên cạnh nhập địa điểm.')
  }

  return (
    <div className="flex flex-1 flex-col">
      <BackBar title="Dẫn đường" onBack={onBack} onRepeat={() => speak(INTRO)} />

      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        <MicButton listening={listening} onClick={listen} color="blue" label="Nói nơi đến" />
        {transcript && (
          <p className="text-xl font-bold" aria-live="polite">
            {'Bạn nói: "'}
            {transcript}
            {'"'}
          </p>
        )}
        {notFound && (
          <p className="text-center text-xl font-bold text-a11y-red" role="alert">
            {notFound}
          </p>
        )}
      </div>

      {!supported && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (typed.trim()) void search(typed)
          }}
          className="mt-6 flex gap-3"
        >
          <label htmlFor="a11y-destination" className="sr-only">
            Nhập nơi muốn đến
          </label>
          <input
            id="a11y-destination"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Nhập nơi muốn đến"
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
      )}
    </div>
  )
}
