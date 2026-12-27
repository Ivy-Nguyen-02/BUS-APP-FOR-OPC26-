import { useEffect, useRef, useState } from 'react'
import { KeyboardAvoidingView, Linking, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BusFront, Gauge, Heart, House, Mic, Navigation, Phone, Volume2 } from 'lucide-react-native'
import type { Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { SPEECH_RATE_LABEL, type SpeechRate } from '@/lib/speech-text'
import { withdrawRequest } from '@/lib/use-assistance'
import { interpretCommand, interpretHeard, type HeardCommand } from '@/lib/voice-command'
import { AccessibilityToggle } from '~/components/a11y-toggle'
import { Logo } from '../components/logo'
import { Button, T } from '~/components/ui'
import { api } from '~/lib/api'
import { useBack } from '~/lib/hooks'
import { useRiderLocation } from '~/lib/location'
import { askPermissions } from '~/lib/permissions'
import { awaitsPlace, buzz, canInterrupt, isSpeaking, microphoneUse, repeatLastMessage, setSpeechRate, speak, stopSpeaking, usesScreenReader, useSpeechRecognition, useVoiceControl, useVoiceMissing, useVoiceReady } from '~/lib/speech'
import { useAssistanceRequest, useEmergencyContact, useHomePlace, useSpeechRatePreference } from '~/lib/store'
import { C, R, shadowMd } from '~/lib/theme'
import { findTripTo, tripFromHere } from '~/lib/trips'
import { ArrivalsView } from './arrivals-view'
import { CallSetupView } from './call-setup-view'
import { BigButton, Pulse, useTitleFocus } from './controls'
import { FavoritesView } from './favorites-view'
import { NavigateView } from './navigate-view'
import { TripView } from './trip-view'
import { MIC_LABEL, VoiceInputContext, useVoiceInput, type HeardHandler } from './voice-input'

type View_ =
  | { name: 'home' | 'favorites' | 'call-setup' }
  /** `home`: the place named is remembered as the rider's home. */
  | { name: 'navigate'; home?: boolean }
  /** `picked`: the stop chosen, when there are several around. */
  | { name: 'arrivals'; picked: string | null }
  | { name: 'trip'; trip: Trip }

const DIAL_MS = 7000

/** After this many places in a row that were not found, the app stops asking: it may be hearing the street. */
const MAX_MISSES = 2
/** A weak network comes and goes: the rider is not told each time. */
const TELL_AGAIN_MS = 5 * 60_000

const RATE_ORDER: SpeechRate[] = ['slow', 'normal', 'fast']

/** The large-button mode where everything on screen is also spoken. */
export function AccessiblePassenger() {
  const [view, setView] = useState<View_>({ name: 'home' })
  const [contact] = useEmergencyContact()
  const [rate, setRate] = useSpeechRatePreference()
  const origin = useRiderLocation()
  const [home, setHome] = useHomePlace()

  // Left over from a trip that ended with the app: no driver should look for this rider.
  const [assistance, setAssistance] = useAssistanceRequest()
  useEffect(() => {
    if (!assistance || view.name === 'trip') return
    setAssistance(null)
    void withdrawRequest(api, assistance)
  }, [assistance, setAssistance, view.name])
  const voiceMissing = useVoiceMissing()
  /** Counts what the rider asked for, so a slow answer does not open over a newer screen. */
  const request = useRef(0)
  /** The one of these that a place is being looked up for. */
  const searching = useRef(-1)

  // Where the phone allows it the microphone is on all the time; the open screen hears first.
  const screen = useRef<HeardHandler | null>(null)
  const guiding = useRef(false)
  const misses = useRef(0)
  const dialTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(dialTimer.current), [])
  /** The rider is told once that a sample position is used. */
  const toldSample = useRef(false)
  const { hears, speaks, state: mic } = useVoiceControl(overhear)
  const help = !hears ? SAY.help : canInterrupt() ? SAY.helpOpen : SAY.helpOpenTouch

  useVoiceReady()
  // Greets the rider each time the app opens in this mode, so it is known to be running and what to do first.
  useEffect(() => {
    let over = false
    void askPermissions()
      .then(microphoneUse)
      .then((use) => {
        // The rider was faster.
        if (over || request.current > 0) return
        if (use === 'open') speak(SAY.welcomeOpen(true), { asks: 'place' })
        else speak(use === 'button' ? SAY.welcome() : SAY.welcomeNoMic(use === 'denied' ? SAY.micDenied : SAY.micUnsupported))
      })
    return () => {
      over = true
    }
  }, [])
  // The microphone was allowed later, in the phone's settings; or this phone turned out not to go on listening.
  const heard = useRef(hears)
  useEffect(() => {
    if (hears === heard.current || usesScreenReader()) return
    heard.current = hears
    if (hears) speak(SAY.micAllowed, { asks: 'place' })
    else if (speaks) speak(SAY.micByButton)
  }, [hears, speaks])
  const toldOffline = useRef(-Infinity)
  useEffect(() => {
    if (mic !== 'offline' || Date.now() - toldOffline.current < TELL_AGAIN_MS) return
    toldOffline.current = Date.now()
    speak(SAY.micOffline, { remember: false })
  }, [mic])

  useEffect(() => setSpeechRate(rate), [rate])
  useEffect(() => stopSpeaking, [])

  function show(next: View_) {
    request.current++
    setView(next)
  }

  /** One step back: from the buses at a stop to the list of stops, otherwise to the main screen. */
  function goBack() {
    if (view.name === 'arrivals' && view.picked !== null) show({ name: 'arrivals', picked: null })
    else goHome()
  }

  function goHome() {
    clearTimeout(dialTimer.current)
    show({ name: 'home' })
    misses.current = 0
    speak(SAY.home, { asks: 'place' })
  }

  /** `personal` when it tells where the rider lives. */
  function openTrip(trip: Trip, opening = '', personal = false) {
    show({ name: 'trip', trip })
    const sample = origin.source === 'sample' && !toldSample.current ? `${SAY.sampleTrip(false)} ` : ''
    if (sample) toldSample.current = true
    speak(opening + sample + SAY.trip(trip), { personal })
  }

  /** Home and favourites: planned again from where the rider stands. */
  async function openKept(trip: Trip) {
    const id = ++request.current
    speak(SAY.searchingTrip, { remember: false })
    const found = await tripFromHere(trip, origin)
    if (id !== request.current) return
    if (found.trip) openTrip(found.trip)
    else speak(found.message)
  }

  /** Home is a place the rider names once. */
  async function goHomeToRest() {
    if (home) return void (await goTo(home))
    askHome()
  }

  function askHome() {
    show({ name: 'navigate', home: true })
  }

  /** `quiet` when the name may not have been meant for the app: nothing is said unless the place is found. */
  async function goTo(place: string, quiet = false): Promise<string | null> {
    // Something overheard does not get in the way of what the rider asked for.
    if (quiet && searching.current === request.current) return null
    const id = quiet ? request.current : ++request.current
    if (!quiet) {
      searching.current = id
      speak(SAY.searching(place), { remember: false, personal: place === home })
    }
    const found = await findTripTo(place, origin, !quiet)
    if (!quiet && searching.current === id) searching.current = -1
    if (id !== request.current) return null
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

  function openNavigate() {
    show({ name: 'navigate' })
  }

  function editContact(message: string) {
    show({ name: 'call-setup' })
    speak(message)
  }

  function callContact() {
    if (!contact) return guiding.current ? speak(SAY.contactMissingNow) : editContact(SAY.contactMissing)
    let dialled = false
    const dial = () => {
      clearTimeout(dialTimer.current)
      if (dialled) return
      dialled = true
      Linking.openURL(`tel:${contact.phone}`).catch(() => speak(SAY.cannotCall))
    }
    speak(SAY.openingCall(contact.name), { personal: true, onEnd: dial })
    // Also when the guide cuts in on that sentence.
    clearTimeout(dialTimer.current)
    dialTimer.current = setTimeout(dial, DIAL_MS)
  }

  function changeRate(next: SpeechRate) {
    setRate(next)
    setSpeechRate(next)
    speak(SAY.rate[next], { remember: false })
  }

  /** After the button was pressed: whatever was said is for the app. */
  function runCommand(text: string) {
    if (screen.current?.(text)) return
    const command = interpretHeard(text, true) ?? interpretCommand(text)
    if (!command) return speak(SAY.notHeard, { remember: false })
    if (endsTrip(command)) return speak(SAY.stillGuiding, { remember: false })
    obey(command.kind === 'go' ? { ...command, sure: true } : command)
  }

  /** During a trip nothing said nearby may end it; only "quay lại" does. */
  const endsTrip = (command: { kind: HeardCommand['kind'] }) => guiding.current && ['home', 'set-home', 'favorites', 'go'].includes(command.kind)

  /** With the microphone always on: people talking nearby get no answer. */
  function overhear(text: string, certain: boolean): boolean {
    if (screen.current?.(text, certain)) return true
    const command = interpretHeard(text, awaitsPlace())
    if (!command || (certain && command.kind === 'go' && !command.sure)) return false
    if (endsTrip(command)) {
      if (command.kind !== 'go' || command.sure) speak(SAY.stillGuiding, { remember: false })
      return true
    }
    if (command.kind !== 'go' || command.sure) buzz()
    obey(command)
    return true
  }

  function obey(command: HeardCommand) {
    switch (command.kind) {
      case 'back':
        return goBack()
      case 'home':
        return void goHomeToRest()
      case 'set-home':
        return askHome()
      case 'arrivals':
        return show({ name: 'arrivals', picked: null })
      case 'favorites':
        return show({ name: 'favorites' })
      case 'call':
        return callContact()
      case 'help':
        return speak(help)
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
        return void goTo(command.place, !command.sure)
    }
  }

  function onMic() {
    if (isSpeaking()) {
      clearTimeout(dialTimer.current)
      return stopSpeaking()
    }
    speak(SAY.whereToOpen, { asks: 'place', remember: false })
  }

  useBack(view.name !== 'home', goBack)

  return (
    <VoiceInputContext value={{ state: mic, hears, speaks, onMic, screen, guiding }}>
    <SafeAreaView style={{ flex: 1, backgroundColor: C.white }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: 4, borderColor: C.foreground, paddingHorizontal: 16, paddingVertical: 10 }}>
        <AccessibilityToggle />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Logo height={40} />
          <HomeTitle key={view.name === 'home' ? 'home' : 'other'} home={view.name === 'home'} />
        </View>
      </View>

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {/* A new screen starts at its top, not where the last one was scrolled to. */}
        <ScrollView key={view.name} contentContainerStyle={{ flexGrow: 1, padding: 16 }} keyboardShouldPersistTaps="handled">
          {view.name === 'home' && (
            <View style={{ flexGrow: 1, gap: 14 }}>
              {voiceMissing && (
                <View style={{ gap: 10, borderRadius: R.xl3, borderWidth: 4, borderColor: C.foreground, padding: 14 }}>
                  <T size={18} weight={700}>
                    Không có mạng nên chưa đọc được. Để nghe cả khi mất mạng, hãy cài giọng tiếng Việt trong phần Chuyển văn bản thành giọng nói.
                  </T>
                  <Button label="Mở cài đặt giọng đọc" tone="dark" onPress={() => Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => Linking.openSettings())} />
                </View>
              )}
              <Row>
                <BigButton color="yellow" icon={Heart} label="Yêu thích" hint="Lộ trình yêu thích. Chọn bằng giọng nói theo số." onPress={() => show({ name: 'favorites' })} />
                <BigButton color="green" icon={House} label="Về nhà" hint="Tìm đường về nhà." onPress={() => void goHomeToRest()} />
              </Row>
              <Row>
                <BigButton color="blue" icon={Navigation} label="Dẫn đường" hint="Dẫn đường đến địa điểm mới bằng giọng nói." onPress={openNavigate} />
                <BigButton color="orange" icon={BusFront} label="Xe sắp đến" hint="Nghe các xe buýt sắp đến trạm gần nhất và chọn xe để theo dõi." onPress={() => show({ name: 'arrivals', picked: null })} />
              </Row>
              <Row>
                <BigButton color="purple" icon={Volume2} label="Trợ giúp" hint="Nghe vị trí từng nút và cách ra lệnh bằng giọng nói." onPress={() => speak(help)} />
                <BigButton
                  color="red"
                  icon={Phone}
                  label="Gọi người thân"
                  hint={contact ? `Gọi cho ${contact.name}.` : 'Chưa lưu số người thân.'}
                  onPress={callContact}
                  onLongPress={() => editContact(SAY.contactChange)}
                  longPressLabel="Đổi số người thân"
                />
              </Row>
              {hears ? <OpenCommandButton /> : <CommandButton onHeard={runCommand} />}
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Gauge size={24} strokeWidth={2.4} color={C.foreground} />
                  <T size={18} weight={800}>
                    Tốc độ đọc
                  </T>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {RATE_ORDER.map((r) => (
                    <Pressable
                      key={r}
                      accessibilityRole="button"
                      accessibilityState={{ selected: rate === r }}
                      accessibilityLabel={`Tốc độ đọc ${SPEECH_RATE_LABEL[r]}`}
                      onPress={() => {
                        buzz()
                        changeRate(r)
                      }}
                      style={{ flex: 1, minHeight: 56, borderRadius: R.xl2, borderWidth: 4, borderColor: C.foreground, backgroundColor: rate === r ? C.foreground : C.white, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <T size={18} weight={800} color={rate === r ? C.white : C.foreground} numberOfLines={1} adjustsFontSizeToFit style={{ paddingHorizontal: 4 }}>
                        {SPEECH_RATE_LABEL[r]}
                      </T>
                    </Pressable>
                  ))}
                </View>
              </View>
              <T size={14} weight={500} color={C.mutedForeground} style={{ textAlign: 'center' }}>
                Giữ nút đỏ 2 giây để đổi số người thân
              </T>
            </View>
          )}
          {view.name === 'favorites' && <FavoritesView onSelect={(trip) => void openKept(trip)} onBack={goHome} />}
          {view.name === 'navigate' && <NavigateView home={view.home === true} onSearch={goTo} onBack={goBack} />}
          {view.name === 'arrivals' && <ArrivalsView picked={view.picked} onPick={(picked) => setView({ name: 'arrivals', picked })} onFollow={openTrip} onBack={goBack} />}
          {view.name === 'trip' && <TripView trip={view.trip} onBack={goHome} />}
          {view.name === 'call-setup' && <CallSetupView onDone={goHome} onBack={goHome} />}
        </ScrollView>
        {!hears && speaks && (view.name === 'arrivals' || view.name === 'trip') && (
          <View style={{ borderTopWidth: 4, borderColor: C.foreground, paddingHorizontal: 16, paddingVertical: 10 }}>
            <CommandButton onHeard={runCommand} short examples={view.name === 'trip' ? 'lên xe, đi đường nào, hoặc quay lại' : 'số 1, trạm khác, hoặc quay lại'} />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
    </VoiceInputContext>
  )
}

/** The name of the app. On the main screen, which has no title of its own, TalkBack begins there. */
function HomeTitle({ home }: { home: boolean }) {
  return home ? <FocusedTitle /> : <T size={18} weight={800}>SmartBus</T>
}

function FocusedTitle() {
  const heading = useTitleFocus('SmartBus, màn hình chính')
  return (
    <View ref={heading} accessible accessibilityRole="header" accessibilityLabel="SmartBus, màn hình chính">
      <T size={18} weight={800}>
        SmartBus
      </T>
    </View>
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return <View style={{ flexGrow: 1, flexDirection: 'row', gap: 14 }}>{children}</View>
}

/** Shows that the microphone is on. It need not be pressed; a press cuts in on the voice. */
function OpenCommandButton() {
  const { state, onMic } = useVoiceInput()
  return <CommandBar listening={state === 'listening'} title={MIC_LABEL[state]} detail={EXAMPLES} label={MIC_LABEL[state]} onPress={onMic} />
}

function CommandButton({ onHeard, short, examples = 'về nhà, xe sắp đến, hoặc tên nơi muốn đến' }: { onHeard: (text: string) => void; /** Always on screen, below what can be scrolled. */ short?: boolean; examples?: string }) {
  const { listening, transcript, start } = useSpeechRecognition()
  return (
    <CommandBar
      listening={listening}
      title={listening ? 'Đang nghe…' : 'Nói lệnh'}
      detail={transcript ? `Bạn nói: “${transcript}”` : short ? null : EXAMPLES}
      label={listening ? 'Đang nghe, hãy nói lệnh' : `Nói lệnh. Ví dụ: ${examples}.`}
      onPress={() => void start(onHeard)}
    />
  )
}

const EXAMPLES = '“Về nhà”, “Xe sắp đến”, “Đi chợ Bến Thành”'

function CommandBar({ listening, title, detail, label, onPress }: { listening: boolean; title: string; detail: string | null; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        buzz()
        onPress()
      }}
      style={[{ minHeight: 96, flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: R.xl3, backgroundColor: C.foreground, padding: 18, overflow: 'hidden' }, shadowMd]}
    >
      {listening && <Pulse radius={R.xl3} />}
      <Mic size={46} strokeWidth={2.4} color={C.white} />
      <View style={{ flex: 1 }}>
        <T size={23} weight={800} color={C.white}>
          {title}
        </T>
        {detail && (
          <T size={15} weight={500} color="rgba(255,255,255,0.85)">
            {detail}
          </T>
        )}
      </View>
    </Pressable>
  )
}
