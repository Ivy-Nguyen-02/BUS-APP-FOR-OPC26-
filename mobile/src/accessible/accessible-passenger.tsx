import { useEffect, useRef, useState } from 'react'
import { KeyboardAvoidingView, Linking, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BusFront, Gauge, Heart, House, Mic, Navigation, Phone, Volume2 } from 'lucide-react-native'
import { HOME_TRIP, tripToSpeech, type Trip } from '@/lib/bus-data'
import { DEFAULT_HELP_MESSAGE, SPEECH_RATE_LABEL, type SpeechRate } from '@/lib/speech-text'
import { interpretCommand } from '@/lib/voice-command'
import { AccessibilityToggle } from '~/components/a11y-toggle'
import { Button, T } from '~/components/ui'
import { useBack } from '~/lib/hooks'
import { useRiderLocation } from '~/lib/location'
import { buzz, repeatLastMessage, setSpeechRate, speak, stopSpeaking, useHasVietnameseVoice, useSpeechRecognition, useSpokenCaption } from '~/lib/speech'
import { useEmergencyContact, useSpeechRatePreference } from '~/lib/store'
import { C, R, shadowMd } from '~/lib/theme'
import { findTripTo, tripFromHere } from '~/lib/trips'
import { ArrivalsView } from './arrivals-view'
import { CallSetupView } from './call-setup-view'
import { BigButton, Pulse } from './controls'
import { FavoritesView } from './favorites-view'
import { NAVIGATE_INTRO, NavigateView } from './navigate-view'
import { TripView } from './trip-view'

type View_ = { name: 'home' | 'favorites' | 'navigate' | 'arrivals' | 'call-setup' } | { name: 'trip'; trip: Trip }

const RATE_ORDER: SpeechRate[] = ['slow', 'normal', 'fast']

/** The large-button mode where everything on screen is also spoken. */
export function AccessiblePassenger() {
  const [view, setView] = useState<View_>({ name: 'home' })
  const [contact] = useEmergencyContact()
  const [rate, setRate] = useSpeechRatePreference()
  const origin = useRiderLocation()
  const caption = useSpokenCaption()
  const hasVoice = useHasVietnameseVoice()
  /** Counts what the rider asked for, so a slow answer does not open over a newer screen. */
  const request = useRef(0)

  useEffect(() => setSpeechRate(rate), [rate])
  useEffect(() => stopSpeaking, [])

  function show(next: View_) {
    request.current++
    setView(next)
  }

  function goHome() {
    show({ name: 'home' })
    speak(`Màn hình chính. ${DEFAULT_HELP_MESSAGE}`)
  }

  function openTrip(trip: Trip) {
    show({ name: 'trip', trip })
    speak(tripToSpeech(trip))
  }

  /** Home and favourites: planned again from where the rider stands. */
  async function openKept(trip: Trip) {
    const id = ++request.current
    speak(`Đang tìm đường: ${trip.name}.`, { remember: false })
    const found = await tripFromHere(trip, origin)
    if (id !== request.current) return
    if (found.trip) openTrip(found.trip)
    else speak(found.message)
  }

  async function goTo(place: string): Promise<string | null> {
    const id = ++request.current
    speak(`Đang tìm đường đến ${place.trim()}.`, { remember: false })
    const found = await findTripTo(place, origin)
    if (id !== request.current) return null
    if (found.trip) {
      openTrip(found.trip)
      return null
    }
    speak(found.message)
    return found.message
  }

  function openNavigate() {
    show({ name: 'navigate' })
    speak(NAVIGATE_INTRO)
  }

  function editContact(message: string) {
    show({ name: 'call-setup' })
    speak(message)
  }

  function callContact() {
    if (!contact) return editContact('Bạn chưa lưu số người thân. Hãy nhờ người bên cạnh nhập tên và số điện thoại, sau đó nhấn nút Lưu màu xanh lá.')
    speak(`Đang mở cuộc gọi cho ${contact.name}. Nhấn nút gọi để gọi.`, {
      onEnd: () => {
        Linking.openURL(`tel:${contact.phone}`).catch(() => speak('Điện thoại này không gọi được.'))
      },
    })
  }

  function changeRate(next: SpeechRate) {
    setRate(next)
    setSpeechRate(next)
    speak(`Tốc độ đọc: ${SPEECH_RATE_LABEL[next]}.`, { remember: false })
  }

  function runCommand(text: string) {
    const command = interpretCommand(text)
    if (!command) return speak('Không nghe rõ. Hãy nhấn nút Nói lệnh và nói lại.')
    switch (command.kind) {
      case 'home':
        return void openKept(HOME_TRIP)
      case 'arrivals':
        return show({ name: 'arrivals' })
      case 'favorites':
        return show({ name: 'favorites' })
      case 'call':
        return callContact()
      case 'help':
        return speak(DEFAULT_HELP_MESSAGE)
      case 'faster':
        return changeRate(RATE_ORDER[Math.min(RATE_ORDER.indexOf(rate) + 1, RATE_ORDER.length - 1)])
      case 'slower':
        return changeRate(RATE_ORDER[Math.max(RATE_ORDER.indexOf(rate) - 1, 0)])
      case 'go':
        return void goTo(command.place)
    }
  }

  useBack(view.name !== 'home', goHome)

  return (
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
              {hasVoice === false && (
                <View style={{ gap: 10, borderRadius: R.xl3, borderWidth: 4, borderColor: C.foreground, padding: 14 }}>
                  <T size={18} weight={700}>
                    Điện thoại chưa có giọng đọc tiếng Việt. Hãy cài giọng tiếng Việt trong phần Chuyển văn bản thành giọng nói.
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
                <BigButton color="purple" icon={Volume2} label="Trợ giúp" hint="Nghe lại hướng dẫn vừa phát." onPress={repeatLastMessage} />
                <BigButton
                  color="red"
                  icon={Phone}
                  label="Gọi người thân"
                  hint={contact ? `Gọi cho ${contact.name}.` : 'Chưa lưu số người thân.'}
                  onPress={callContact}
                  onLongPress={() => editContact('Đổi số người thân. Hãy nhờ người bên cạnh nhập số mới.')}
                  longPressLabel="Đổi số người thân"
                />
              </Row>
              <CommandButton onHeard={runCommand} />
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

      {/* What the voice is saying, in large print. Those who cannot see it hear it already. */}
      {caption !== '' && (
        <View importantForAccessibility="no-hide-descendants" style={{ backgroundColor: C.foreground, paddingHorizontal: 16, paddingVertical: 12 }}>
          <T size={18} weight={700} color={C.white} numberOfLines={3} maxFontSizeMultiplier={1.3}>
            {caption}
          </T>
        </View>
      )}
    </SafeAreaView>
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return <View style={{ flexGrow: 1, flexDirection: 'row', gap: 14 }}>{children}</View>
}

function CommandButton({ onHeard }: { onHeard: (text: string) => void }) {
  const { listening, transcript, start } = useSpeechRecognition()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={listening ? 'Đang nghe, hãy nói lệnh' : 'Nói lệnh. Ví dụ: về nhà, xe sắp đến, hoặc tên nơi muốn đến.'}
      onPress={() => {
        buzz()
        void start(onHeard)
      }}
      style={[{ minHeight: 96, flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: R.xl3, backgroundColor: C.foreground, padding: 18, overflow: 'hidden' }, shadowMd]}
    >
      {listening && <Pulse radius={R.xl3} />}
      <Mic size={46} strokeWidth={2.4} color={C.white} />
      <View style={{ flex: 1 }}>
        <T size={23} weight={800} color={C.white}>
          {listening ? 'Đang nghe…' : 'Nói lệnh'}
        </T>
        <T size={15} weight={500} color="rgba(255,255,255,0.85)">
          {transcript ? `Bạn nói: “${transcript}”` : '“Về nhà”, “Xe sắp đến”, “Đi chợ Bến Thành”'}
        </T>
      </View>
    </Pressable>
  )
}
