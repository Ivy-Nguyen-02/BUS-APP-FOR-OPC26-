'use client'

import { useEffect, useRef, useState } from 'react'
import { BusFront, Gauge, Heart, House, Mic, MicOff, Navigation, Phone, Volume2 } from 'lucide-react'
import { AccessibilityToggle } from '@/components/accessibility-toggle'
import { Logo } from '@/components/logo'
import type { Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { useAssistanceRequest, useEmergencyContact, useHomePlace, useSpeechRatePreference } from '@/lib/persistent-store'
import { findTripTo, tripFromHere, type Origin } from '@/lib/plan-client'
import {
  SPEECH_RATE_LABEL,
  awaitsPlace,
  canListen,
  buzz,
  isSpeaking,
  prepareMicrophone,
  repeatLastMessage,
  setSpeechRate,
  speak,
  stopSpeaking,
  useSpokenCaption,
  useVoiceControl,
  useVoiceMute,
  useVoiceReady,
  waysToInterrupt,
  type SpeechRate,
} from '@/lib/speech'
import { withdrawRequest } from '@/lib/use-assistance'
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
  /** `home`: the place named is remembered as the rider's home. */
  | { name: 'navigate'; home?: boolean }
  /** `picked`: the stop chosen, when there are several around. */
  | { name: 'arrivals'; picked: string | null }
  | { name: 'call-setup' }
  | { name: 'trip'; trip: Trip }

function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

const DIAL_MS = 5000

/** After this many places in a row that were not found, the app stops asking: it may be hearing the street. */
const MAX_MISSES = 2

/** A weak network comes and goes: the rider is not told each time. */
const TELL_AGAIN_MS = 5 * 60_000

const RATE_ORDER: SpeechRate[] = ['slow', 'normal', 'fast']

export function AccessiblePassenger() {
  const [view, setView] = useState<View>({ name: 'home' })
  const [contact] = useEmergencyContact()
  const [rate, setRate] = useSpeechRatePreference()
  const { here, fromGps, stops, locating, nothingNear, gps } = useNearby()
  const origin: Origin = { position: here, source: fromGps ? 'gps' : 'sample' }
  /** The rider is told once that a sample position is used. */
  const toldSample = useRef(false)
  /** Counts what was asked for, so a slow answer does not open over something newer. */
  const turn = useRef(0)
  /** The one of these that a place is being looked up for. */
  const searching = useRef(-1)
  const caption = useSpokenCaption()
  // What the voice says is not shown. Only without sound is it given to a screen reader, as the one way left to know it.
  const silent = useVoiceMute()
  const [home, setHome] = useHomePlace()

  useVoiceReady(() => `${SAY.welcomeOpen(canListen())} ${SAY.gotIt}`)
  // A page opened with this mode on may not speak before it is touched.
  const nothingSaid = useRef(true)
  if (caption !== '') nothingSaid.current = false
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const greet = () => {
      timer = setTimeout(() => nothingSaid.current && speak(SAY.welcomeOpen(canListen()), { asks: 'place' }), 400)
    }
    window.addEventListener('pointerup', greet, { once: true })
    window.addEventListener('keyup', greet, { once: true })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointerup', greet)
      window.removeEventListener('keyup', greet)
    }
  }, [])

  // Left over from a trip that ended with the page: no driver should look for this rider.
  const [request, setRequest] = useAssistanceRequest()
  useEffect(() => {
    if (!request || view.name === 'trip') return
    setRequest(null)
    void withdrawRequest((path, init) => fetch(path, init), request)
  }, [request, setRequest, view.name])

  useEffect(() => setSpeechRate(rate), [rate])

  // The microphone is on all the time; the open screen hears first.
  const [micOn, setMicOn] = useState(true)
  const screen = useRef<HeardHandler | null>(null)
  const guiding = useRef(false)
  const misses = useRef(0)
  const dialTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(dialTimer.current), [])
  const mic = useVoiceControl(micOn, (text) => {
    if (!screen.current?.(text)) void obey(text)
  }, { interrupt: true })
  const hears = mic !== 'unsupported' && mic !== 'denied'

  const help = () => (hears ? { words: SAY.helpOpen, touch: SAY.helpOpenTouch }[waysToInterrupt()] : SAY.helpByHand)

  // Said once, so a rider who cannot see knows why nothing answers.
  const toldMic = useRef('')
  const toldMicAt = useRef(0)
  useEffect(() => {
    if ((mic !== 'denied' && mic !== 'offline') || (toldMic.current === mic && Date.now() - toldMicAt.current < TELL_AGAIN_MS)) return
    toldMic.current = mic
    toldMicAt.current = Date.now()
    speak(mic === 'denied' ? SAY.micDenied : SAY.micOffline, { remember: false })
  }, [mic])

  async function onMic() {
    buzz()
    if (isSpeaking()) {
      clearTimeout(dialTimer.current)
      return stopSpeaking()
    }
    if (mic === 'unsupported') return speak(SAY.noMicHere)
    if (mic === 'denied') {
      setMicOn(false)
      if (await prepareMicrophone()) toldMic.current = ''
      else speak(SAY.micDenied)
      return setMicOn(true)
    }
    speak(SAY.whereToOpen, { asks: 'place', remember: false })
  }

  /** One step back: from the buses at a stop to the list of stops, otherwise to the main screen. */
  function goBack() {
    if (view.name === 'arrivals' && view.picked !== null) setView({ name: 'arrivals', picked: null })
    else goHome()
  }

  function goHome() {
    clearTimeout(dialTimer.current)
    turn.current++
    setView({ name: 'home' })
    misses.current = 0
    speak(SAY.home, { asks: 'place' })
  }

  /** `personal` when it tells where the rider lives. */
  function openTrip(trip: Trip, opening = '', personal = false) {
    turn.current++
    setView({ name: 'trip', trip })
    const sample = origin.source === 'sample' && !toldSample.current ? `${SAY.sampleTrip(nothingNear)} ` : ''
    if (sample) toldSample.current = true
    speak(opening + sample + SAY.trip(trip), { personal })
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

  /** Home is a place the rider names once. */
  async function goHomeToRest() {
    if (home) return void (await goTo(home))
    askHome()
  }

  function askHome() {
    setView({ name: 'navigate', home: true })
  }

  /**
   * Opens the way to a place by name; otherwise says why there is none and returns that sentence.
   * `quiet` when the name may not have been meant for the app: nothing is said unless the place is found.
   */
  async function goTo(place: string, quiet = false): Promise<string | null> {
    // Something overheard does not get in the way of what the rider asked for.
    if (quiet && searching.current === turn.current) return null
    const mine = quiet ? turn.current : ++turn.current
    if (!quiet) {
      searching.current = mine
      speak(SAY.searching(place), { remember: false, personal: place === home })
    }
    const found = await findTripTo(fetch, place, origin, !quiet)
    if (!quiet && searching.current === mine) searching.current = -1
    if (mine !== turn.current) return null
    if (found.trip) {
      misses.current = 0
      const isHome = !quiet && view.name === 'navigate' && view.home === true
      if (isHome) setHome(place.trim())
      openTrip(found.trip, isHome ? `${SAY.homeSaved(place)} ` : '', isHome || place === home)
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
    if (!contact && guiding.current) return speak(SAY.contactMissingNow)
    if (!contact) {
      setView({ name: 'call-setup' })
      speak(SAY.contactMissing)
      return
    }
    let dialled = false
    const dial = () => {
      clearTimeout(dialTimer.current)
      if (dialled) return
      dialled = true
      window.location.href = telHref(contact.phone)
    }
    speak(SAY.calling(contact.name), { personal: true, onEnd: dial })
    // Also when the guide cuts in on that sentence.
    clearTimeout(dialTimer.current)
    dialTimer.current = setTimeout(dial, DIAL_MS)
  }

  function changeRate(next: SpeechRate) {
    setRate(next)
    setSpeechRate(next)
    speak(SAY.rate[next], { remember: false })
  }

  useBack(view.name === 'home' ? null : view.name === 'arrivals' && view.picked !== null ? 'buses' : view.name, goBack, '/hanh-khach')

  async function obey(text: string) {
    const command = interpretHeard(text, awaitsPlace())
    if (!command) {
      // The name of a place alone, on the main screen. Anything else is people talking nearby, who get no answer.
      const words = text.trim().split(/\s+/).length
      if (view.name === 'home' && !guiding.current && words >= 2 && words <= 6) await goTo(text, true)
      return
    }
    // During a trip nothing said nearby may end it; only "quay lại" does.
    if (guiding.current && (command.kind === 'home' || command.kind === 'set-home' || command.kind === 'favorites' || command.kind === 'go')) {
      if (command.kind !== 'go' || command.sure) speak(SAY.stillGuiding, { remember: false })
      return
    }
    if (command.kind !== 'go' || command.sure) buzz()
    switch (command.kind) {
      case 'back':
        return goBack()
      case 'home':
        return goHomeToRest()
      case 'set-home':
        return askHome()
      case 'arrivals':
        return setView({ name: 'arrivals', picked: null })
      case 'favorites':
        return openFavorites()
      case 'call':
        return callContact()
      case 'help':
        return speak(help())
      case 'repeat':
        return repeatLastMessage()
      case 'time':
        return speak(SAY.time())
      case 'thanks':
        return speak(SAY.thanks, { remember: false })
      case 'quiet':
        clearTimeout(dialTimer.current)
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
        <p className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
          <Logo className="h-10" />
          SmartBus
        </p>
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
                <BigButton color="green" icon={House} label="Về nhà" hint="Tìm đường về nhà." onClick={() => void goHomeToRest()} />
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
                  onClick={() => setView({ name: 'arrivals', picked: null })}
                />
              </li>
              <li>
                <BigButton color="purple" icon={Volume2} label="Trợ giúp" hint="Nghe vị trí từng nút và cách ra lệnh bằng giọng nói." onClick={() => speak(help())} />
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
        {view.name === 'navigate' && <NavigateView home={view.home === true} onSearch={goTo} onBack={goBack} />}
        {view.name === 'arrivals' && <ArrivalsView stops={stops} here={here} fromGps={fromGps} locating={locating} nothingNear={nothingNear} picked={view.picked} onPick={(picked) => setView({ name: 'arrivals', picked })} onFollow={openTrip} onBack={goBack} />}
        {view.name === 'trip' && <TripView trip={view.trip} gps={gps} locating={locating} onBack={goHome} />}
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
