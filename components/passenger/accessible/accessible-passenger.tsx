'use client'

import { useEffect, useRef, useState } from 'react'
import { BusFront, Gauge, Heart, House, Mic, MicOff, Navigation, Phone, Volume2 } from 'lucide-react'
import { AccessibilityToggle } from '@/components/accessibility-toggle'
import { HOME_TRIP, type Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { useEmergencyContact, useSpeechRatePreference } from '@/lib/persistent-store'
import { findTripTo, tripFromHere, type Origin } from '@/lib/plan-client'
import {
  SPEECH_RATE_LABEL,
  awaitsPlace,
  buzz,
  canSpeak,
  isSpeaking,
  prepareMicrophone,
  repeatLastMessage,
  setSpeechRate,
  speak,
  stopSpeaking,
  useSpokenCaption,
  useVoiceControl,
  type SpeechRate,
} from '@/lib/speech'
import { useBack } from '@/lib/use-back'
import { useNearby } from '@/lib/use-nearby'
import { cn } from '@/lib/utils'
import { interpretHeard } from '@/lib/voice-command'
import { ArrivalsView } from './arrivals-view'
import { BigButton } from './big-button'
import { CallSetupView } from './call-setup-view'
import { FavoritesView } from './favorites-view'
import { NavigateView } from './navigate-view'
import { TripView } from './trip-view'
import { MIC_LABEL, VoiceInputContext, type HeardHandler } from './voice-input'

type View =
  | { name: 'home' }
  | { name: 'favorites' }
  | { name: 'navigate' }
  | { name: 'arrivals' }
  | { name: 'call-setup' }
  | { name: 'trip'; trip: Trip }

function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

/** After this many places in a row that were not found, the app stops asking: it may be hearing the street. */
const MAX_MISSES = 2

const RATE_ORDER: SpeechRate[] = ['slow', 'normal', 'fast']

export function AccessiblePassenger() {
  const [view, setView] = useState<View>({ name: 'home' })
  const [contact] = useEmergencyContact()
  const [rate, setRate] = useSpeechRatePreference()
  const { here, fromGps, stops, locating, nothingNear } = useNearby()
  const origin: Origin = { position: here, source: fromGps ? 'gps' : 'sample' }
  /** The rider is told once that a sample position is used. */
  const toldSample = useRef(false)
  /** Counts what was asked for, so a slow answer does not open over something newer. */
  const turn = useRef(0)
  const caption = useSpokenCaption()
  // What the voice says is not shown. Only without sound is it given to a screen reader, as the one way left to know it.
  const [silent, setSilent] = useState(false)
  useEffect(() => setSilent(!canSpeak()), [])

  useEffect(() => setSpeechRate(rate), [rate])

  // The microphone is on all the time; the open screen hears first.
  const [micOn, setMicOn] = useState(true)
  const screen = useRef<HeardHandler | null>(null)
  const guiding = useRef(false)
  const misses = useRef(0)
  const mic = useVoiceControl(micOn, (text) => {
    if (!screen.current?.(text)) void obey(text)
  })
  const hears = mic !== 'unsupported' && mic !== 'denied'

  // Said once, so a rider who cannot see knows why nothing answers.
  const toldMic = useRef('')
  useEffect(() => {
    if (mic === 'listening') toldMic.current = ''
    if ((mic !== 'denied' && mic !== 'offline') || toldMic.current === mic) return
    toldMic.current = mic
    speak(mic === 'denied' ? SAY.micDenied : SAY.micOffline, { remember: false })
  }, [mic])

  async function onMic() {
    buzz()
    if (isSpeaking()) return stopSpeaking()
    if (mic === 'unsupported') return speak(SAY.noMicHere)
    if (mic === 'denied') {
      setMicOn(false)
      if (await prepareMicrophone()) toldMic.current = ''
      else speak(SAY.micDenied)
      return setMicOn(true)
    }
    speak(SAY.whereToOpen, { asks: 'place', remember: false })
  }

  function goHome() {
    turn.current++
    setView({ name: 'home' })
    misses.current = 0
    speak(SAY.home, { asks: 'place' })
  }

  function openTrip(trip: Trip) {
    setView({ name: 'trip', trip })
    const sample = origin.source === 'sample' && !toldSample.current ? `${SAY.sampleLocation} ` : ''
    if (sample) toldSample.current = true
    speak(sample + SAY.trip(trip))
  }

  /** A favourite trip, from where the rider is now. */
  async function openFavorite(trip: Trip) {
    const mine = ++turn.current
    if (origin.source === 'gps') speak(SAY.searchingTrip, { remember: false })
    const found = await tripFromHere(fetch, trip, origin)
    if (mine !== turn.current) return
    if (found.trip) openTrip(found.trip)
    else speak(found.message)
  }

  /**
   * Opens the way to a place by name; otherwise says why there is none and returns that sentence.
   * `quiet` when the name may not have been meant for the app: nothing is said unless the place is found.
   */
  async function goTo(place: string, quiet = false): Promise<string | null> {
    const mine = ++turn.current
    if (!quiet) speak(SAY.searching(place), { remember: false })
    const found = await findTripTo(fetch, place, origin)
    if (mine !== turn.current) return null
    if (found.trip) {
      misses.current = 0
      openTrip(found.trip)
      return null
    }
    if (!quiet) speak(found.message, { asks: ++misses.current < MAX_MISSES ? 'place' : undefined })
    return found.message
  }

  function openFavorites() {
    setView({ name: 'favorites' })
  }

  function openNavigate() {
    setView({ name: 'navigate' })
  }

  function callContact() {
    if (!contact) {
      setView({ name: 'call-setup' })
      speak(SAY.contactMissing)
      return
    }
    speak(SAY.calling(contact.name), {
      personal: true,
      onEnd: () => {
        window.location.href = telHref(contact.phone)
      },
    })
  }

  function changeRate(next: SpeechRate) {
    setRate(next)
    setSpeechRate(next)
    speak(SAY.rate[next], { remember: false })
  }

  useBack(view.name === 'home' ? null : view.name, goHome, '/hanh-khach')

  async function obey(text: string) {
    const command = interpretHeard(text, awaitsPlace())
    // Not for the app: people talking nearby get no answer.
    if (!command) return
    // During a trip nothing said nearby may end it; only "quay lại" does.
    if (guiding.current && (command.kind === 'home' || command.kind === 'favorites' || command.kind === 'go')) {
      if (command.kind !== 'go' || command.sure) speak(SAY.stillGuiding, { remember: false })
      return
    }
    if (command.kind !== 'go' || command.sure) buzz()
    switch (command.kind) {
      case 'back':
        return goHome()
      case 'home':
        return openFavorite(HOME_TRIP)
      case 'arrivals':
        return setView({ name: 'arrivals' })
      case 'favorites':
        return openFavorites()
      case 'call':
        return callContact()
      case 'help':
        return speak(SAY.helpOpen)
      case 'repeat':
        return repeatLastMessage()
      case 'time':
        return speak(SAY.time())
      case 'thanks':
        return speak(SAY.thanks, { remember: false })
      case 'quiet':
        return stopSpeaking()
      case 'faster':
        return changeRate(RATE_ORDER[Math.min(RATE_ORDER.indexOf(rate) + 1, RATE_ORDER.length - 1)])
      case 'slower':
        return changeRate(RATE_ORDER[Math.max(RATE_ORDER.indexOf(rate) - 1, 0)])
      case 'go':
        await goTo(command.place, !command.sure)
        return
    }
  }

  const MicIcon = hears ? Mic : MicOff

  return (
    <VoiceInputContext value={{ state: mic, hears, onMic: () => void onMic(), screen, guiding }}>
    <div className="flex min-h-dvh flex-col bg-white">
      <header className="flex items-center justify-between gap-3 border-b-4 border-foreground px-4 py-3">
        <AccessibilityToggle className="py-2 text-base" />
      </header>

      <main className="flex flex-1 flex-col p-4">
        {view.name === 'home' && (
          <>
            <h1 className="sr-only">Chế độ hỗ trợ người khiếm thị</h1>
            <ul className="grid flex-1 grid-cols-2 gap-4 [&>li]:flex [&>li>button]:flex-1">
              <li>
                <BigButton color="yellow" icon={Heart} label="Yêu thích" hint="Lộ trình yêu thích. Chọn bằng giọng nói theo số." onClick={openFavorites} />
              </li>
              <li>
                <BigButton color="green" icon={House} label="Về nhà" hint="Tìm đường về nhà." onClick={() => void openFavorite(HOME_TRIP)} />
              </li>
              <li>
                <BigButton color="blue" icon={Navigation} label="Dẫn đường" hint="Dẫn đường đến địa điểm mới bằng giọng nói." onClick={openNavigate} />
              </li>
              <li>
                <BigButton
                  color="orange"
                  icon={BusFront}
                  label="Xe sắp đến"
                  hint="Nghe các xe buýt sắp đến trạm gần nhất và chọn xe để theo dõi."
                  onClick={() => setView({ name: 'arrivals' })}
                />
              </li>
              <li>
                <BigButton color="purple" icon={Volume2} label="Trợ giúp" hint="Nghe vị trí từng nút và cách ra lệnh bằng giọng nói." onClick={() => speak(hears ? SAY.helpOpen : SAY.help)} />
              </li>
              <li>
                <BigButton
                  color="red"
                  icon={Phone}
                  label="Gọi người thân"
                  hint={contact ? `Gọi cho ${contact.name}. Giữ 2 giây để đổi số.` : 'Chưa lưu số người thân.'}
                  onClick={callContact}
                  onLongPress={() => {
                    setView({ name: 'call-setup' })
                    speak(SAY.contactChange)
                  }}
                />
              </li>
            </ul>

            <button
              type="button"
              onClick={() => void onMic()}
              className="relative mt-4 flex min-h-24 w-full items-center justify-center gap-4 overflow-hidden rounded-3xl bg-foreground p-4 text-white shadow-md focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/40"
            >
              {mic === 'listening' && <span className="absolute inset-0 animate-pulse bg-white/20 motion-reduce:animate-none" aria-hidden="true" />}
              <MicIcon className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
              <span className="text-left">
                <span className="block text-2xl font-extrabold leading-tight">{MIC_LABEL[mic]}</span>
                <span className="block text-base font-medium text-white/85">{hears ? '"Về nhà", "Xe sắp đến", "Đi chợ Bến Thành"' : 'Bạn dùng sáu nút lớn ở trên nhé'}</span>
              </span>
            </button>

            <div className="mt-4" role="group" aria-label="Tốc độ đọc">
              <p className="mb-2 flex items-center gap-2 text-lg font-extrabold" aria-hidden="true">
                <Gauge className="size-6 shrink-0" strokeWidth={2.4} />
                Tốc độ đọc
              </p>
              <div className="grid grid-cols-3 gap-2">
                {RATE_ORDER.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={rate === r}
                    aria-label={`Tốc độ đọc ${SPEECH_RATE_LABEL[r]}`}
                    onClick={() => changeRate(r)}
                    className={cn(
                      'min-h-12 rounded-2xl border-4 border-foreground px-4 text-lg font-extrabold focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30',
                      rate === r ? 'bg-foreground text-white' : 'bg-white',
                    )}
                  >
                    {SPEECH_RATE_LABEL[r]}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-3 text-center text-sm font-medium text-muted-foreground">Giữ nút đỏ 2 giây để đổi số người thân</p>
          </>
        )}

        {view.name === 'favorites' && <FavoritesView onSelect={(trip) => void openFavorite(trip)} onBack={goHome} />}
        {view.name === 'navigate' && <NavigateView onSearch={goTo} onBack={goHome} />}
        {view.name === 'arrivals' && <ArrivalsView stop={stops[0]} fromGps={fromGps} locating={locating} nothingNear={nothingNear} onFollow={openTrip} onBack={goHome} />}
        {view.name === 'trip' && <TripView trip={view.trip} onBack={goHome} />}
        {view.name === 'call-setup' && <CallSetupView onDone={goHome} onBack={goHome} />}
      </main>

      {silent && (
        <p className="sr-only" aria-live="assertive">
          {caption}
        </p>
      )}
    </div>
    </VoiceInputContext>
  )
}
