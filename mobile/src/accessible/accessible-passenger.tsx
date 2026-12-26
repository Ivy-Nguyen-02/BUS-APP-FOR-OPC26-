import { useEffect, useRef, useState } from 'react'
import { KeyboardAvoidingView, Linking, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BusFront, Gauge, Heart, House, Mic, Navigation, Phone, Volume2 } from 'lucide-react-native'
import { HOME_TRIP, type Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { SPEECH_RATE_LABEL, type SpeechRate } from '@/lib/speech-text'
import { interpretCommand, interpretHeard, type HeardCommand } from '@/lib/voice-command'
import { AccessibilityToggle } from '~/components/a11y-toggle'
import { Button, T } from '~/components/ui'
import { useBack } from '~/lib/hooks'
import { useRiderLocation } from '~/lib/location'
import { awaitsPlace, buzz, isSpeaking, repeatLastMessage, setSpeechRate, speak, stopSpeaking, useSpeechRecognition, useVoiceControl, useVoiceMissing } from '~/lib/speech'
import { useEmergencyContact, useSpeechRatePreference } from '~/lib/store'
import { C, R, shadowMd } from '~/lib/theme'
import { findTripTo, tripFromHere } from '~/lib/trips'
import { ArrivalsView } from './arrivals-view'
import { CallSetupView } from './call-setup-view'
import { BigButton, Pulse } from './controls'
import { FavoritesView } from './favorites-view'
import { NavigateView } from './navigate-view'
import { TripView } from './trip-view'
import { MIC_LABEL, VoiceInputContext, useVoiceInput, type HeardHandler } from './voice-input'

type View_ = { name: 'home' | 'favorites' | 'navigate' | 'arrivals' | 'call-setup' } | { name: 'trip'; trip: Trip }

/** After this many places in a row that were not found, the app stops asking: it may be hearing the street. */
const MAX_MISSES = 2

const RATE_ORDER: SpeechRate[] = ['slow', 'normal', 'fast']

/** The large-button mode where everything on screen is also spoken. */
export function AccessiblePassenger() {
  const [view, setView] = useState<View_>({ name: 'home' })
  const [contact] = useEmergencyContact()
  const [rate, setRate] = useSpeechRatePreference()
  const origin = useRiderLocation()
  const voiceMissing = useVoiceMissing()
  /** Counts what the rider asked for, so a slow answer does not open over a newer screen. */
  const request = useRef(0)

  // Where the phone allows it the microphone is on all the time; the open screen hears first.
  const screen = useRef<HeardHandler | null>(null)
  const guiding = useRef(false)
  const misses = useRef(0)
  const { hears, state: mic } = useVoiceControl(overhear)
  const help = hears ? SAY.helpOpen : SAY.help

  // Greets the rider each time the app opens in this mode, so it is known to be running and what to do first.
  useEffect(() => speak(hears ? SAY.welcomeOpen(true) : SAY.welcome(), hears ? { asks: 'place' } : {}), []) // eslint-disable-line react-hooks/exhaustive-deps
  const toldOffline = useRef(false)
  useEffect(() => {
    if (mic === 'listening') toldOffline.current = false
    if (mic !== 'offline' || toldOffline.current) return
    toldOffline.current = true
    speak(SAY.micOffline, { remember: false })
  }, [mic])

  useEffect(() => setSpeechRate(rate), [rate])
  useEffect(() => stopSpeaking, [])

  function show(next: View_) {
    request.current++
    setView(next)
  }

  function goHome() {
    show({ name: 'home' })
    misses.current = 0
    speak(SAY.home, { asks: 'place' })
  }

  function openTrip(trip: Trip) {
    show({ name: 'trip', trip })
    speak(SAY.trip(trip))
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

  /** `quiet` when the name may not have been meant for the app: nothing is said unless the place is found. */
  async function goTo(place: string, quiet = false): Promise<string | null> {
    const id = ++request.current
    if (!quiet) speak(SAY.searching(place), { remember: false })
    const found = await findTripTo(place, origin)
    if (id !== request.current) return null
    if (found.trip) {
      misses.current = 0
      openTrip(found.trip)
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
    if (!contact) return editContact(SAY.contactMissing)
    speak(SAY.openingCall(contact.name), {
      personal: true,
      onEnd: () => {
        Linking.openURL(`tel:${contact.phone}`).catch(() => speak(SAY.cannotCall))
      },
    })
  }

  function changeRate(next: SpeechRate) {
    setRate(next)
    setSpeechRate(next)
    speak(SAY.rate[next], { remember: false })
  }

  /** After the button was pressed: whatever was said is for the app. */
  function runCommand(text: string) {
    const command = interpretCommand(text)
    if (!command) return speak(SAY.notHeard, { remember: false })
    obey(command.kind === 'go' ? { ...command, sure: true } : command)
  }

  /** With the microphone always on: people talking nearby get no answer. */
  function overhear(text: string) {
    if (screen.current?.(text)) return
    const command = interpretHeard(text, awaitsPlace())
    if (!command) return
    // During a trip nothing said nearby may end it; only "quay lại" does.
    if (guiding.current && (command.kind === 'home' || command.kind === 'favorites' || command.kind === 'go')) {
      if (command.kind !== 'go' || command.sure) speak(SAY.stillGuiding, { remember: false })
      return
    }
    if (command.kind !== 'go' || command.sure) buzz()
    obey(command)
  }

  function obey(command: HeardCommand) {
    switch (command.kind) {
      case 'back':
        return goHome()
      case 'home':
        return void openKept(HOME_TRIP)
      case 'arrivals':
        return show({ name: 'arrivals' })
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
    if (isSpeaking()) return stopSpeaking()
    speak(SAY.whereToOpen, { asks: 'place', remember: false })
  }

  useBack(view.name !== 'home', goHome)

  return (
    <VoiceInputContext value={{ state: mic, hears, onMic, screen, guiding }}>
    <SafeAreaView style={{ flex: 1, backgroundColor: C.white }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: 4, borderColor: C.foreground, paddingHorizontal: 16, paddingVertical: 10 }}>
        <AccessibilityToggle />
        <T size={18} weight={800}>
          SmartBus
        </T>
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
                <BigButton color="green" icon={House} label="Về nhà" hint="Tìm đường về nhà." onPress={() => void openKept(HOME_TRIP)} />
              </Row>
              <Row>
                <BigButton color="blue" icon={Navigation} label="Dẫn đường" hint="Dẫn đường đến địa điểm mới bằng giọng nói." onPress={openNavigate} />
                <BigButton color="orange" icon={BusFront} label="Xe sắp đến" hint="Nghe các xe buýt sắp đến trạm gần nhất và chọn xe để theo dõi." onPress={() => show({ name: 'arrivals' })} />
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
                      <T size={18} weight={800} color={rate === r ? C.white : C.foreground}>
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
          {view.name === 'navigate' && <NavigateView onSearch={goTo} onBack={goHome} />}
          {view.name === 'arrivals' && <ArrivalsView onFollow={openTrip} onBack={goHome} />}
          {view.name === 'trip' && <TripView trip={view.trip} onBack={goHome} />}
          {view.name === 'call-setup' && <CallSetupView onDone={goHome} onBack={goHome} />}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
    </VoiceInputContext>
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

function CommandButton({ onHeard }: { onHeard: (text: string) => void }) {
  const { listening, transcript, start } = useSpeechRecognition()
  return (
    <CommandBar
      listening={listening}
      title={listening ? 'Đang nghe…' : 'Nói lệnh'}
      detail={transcript ? `Bạn nói: “${transcript}”` : EXAMPLES}
      label={listening ? 'Đang nghe, hãy nói lệnh' : 'Nói lệnh. Ví dụ: về nhà, xe sắp đến, hoặc tên nơi muốn đến.'}
      onPress={() => void start(onHeard)}
    />
  )
}

const EXAMPLES = '“Về nhà”, “Xe sắp đến”, “Đi chợ Bến Thành”'

function CommandBar({ listening, title, detail, label, onPress }: { listening: boolean; title: string; detail: string; label: string; onPress: () => void }) {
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
        <T size={15} weight={500} color="rgba(255,255,255,0.85)">
          {detail}
        </T>
      </View>
    </Pressable>
  )
}
