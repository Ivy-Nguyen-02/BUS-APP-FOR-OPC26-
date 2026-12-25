'use client'

import { useEffect, useState } from 'react'
import { BusFront, Gauge, Heart, House, Mic, Navigation, Phone, Volume2 } from 'lucide-react'
import { AccessibilityToggle } from '@/components/accessibility-toggle'
import { SwitchRoleButton } from '@/components/switch-role-button'
import { HOME_TRIP, KNOWN_DESTINATIONS, tripToSpeech, type Trip } from '@/lib/bus-data'
import { useEmergencyContact, useSpeechRatePreference } from '@/lib/persistent-store'
import { findTripTo } from '@/lib/plan-client'
import {
  DEFAULT_HELP_MESSAGE,
  SPEECH_RATE_LABEL,
  buzz,
  canSpeak,
  repeatLastMessage,
  setSpeechRate,
  speak,
  useSpeechRecognition,
  useSpokenCaption,
  type SpeechRate,
} from '@/lib/speech'
import { cn } from '@/lib/utils'
import { interpretCommand } from '@/lib/voice-command'
import { ArrivalsView } from './arrivals-view'
import { BigButton } from './big-button'
import { CallSetupView } from './call-setup-view'
import { FavoritesView } from './favorites-view'
import { NavigateView } from './navigate-view'
import { TripView } from './trip-view'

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

const RATE_ORDER: SpeechRate[] = ['slow', 'normal', 'fast']

export function AccessiblePassenger() {
  const [view, setView] = useState<View>({ name: 'home' })
  const [contact] = useEmergencyContact()
  const [rate, setRate] = useSpeechRatePreference()
  const { supported, listening, transcript, start } = useSpeechRecognition()
  const caption = useSpokenCaption()
  // Without a speech engine the caption is the only output, so a screen reader must be told about it.
  const [silent, setSilent] = useState(false)
  useEffect(() => setSilent(!canSpeak()), [])

  useEffect(() => setSpeechRate(rate), [rate])

  function goHome() {
    setView({ name: 'home' })
    speak('Màn hình chính. ' + DEFAULT_HELP_MESSAGE)
  }

  function openTrip(trip: Trip) {
    setView({ name: 'trip', trip })
    speak(tripToSpeech(trip))
  }

  function openFavorites() {
    setView({ name: 'favorites' })
  }

  function openNavigate() {
    setView({ name: 'navigate' })
    speak('Dẫn đường. Nhấn nút micro lớn ở giữa màn hình, sau đó nói tên nơi bạn muốn đến.')
  }

  function callContact() {
    if (!contact) {
      setView({ name: 'call-setup' })
      speak('Bạn chưa lưu số người thân. Hãy nhờ người bên cạnh nhập tên và số điện thoại, sau đó nhấn nút Lưu màu xanh lá.')
      return
    }
    speak(`Đang gọi ${contact.name}.`, {
      onEnd: () => {
        window.location.href = telHref(contact.phone)
      },
    })
  }

  function changeRate(next: SpeechRate) {
    setRate(next)
    setSpeechRate(next)
    speak(`Tốc độ đọc: ${SPEECH_RATE_LABEL[next]}.`, { remember: false })
  }

  async function runCommand(text: string) {
    const command = interpretCommand(text)
    if (!command) return speak('Không nghe rõ. Hãy nhấn nút Nói lệnh và nói lại.')
    switch (command.kind) {
      case 'home':
        return openTrip(HOME_TRIP)
      case 'arrivals':
        return setView({ name: 'arrivals' })
      case 'favorites':
        return openFavorites()
      case 'call':
        return callContact()
      case 'help':
        return speak(DEFAULT_HELP_MESSAGE)
      case 'faster':
        return changeRate(RATE_ORDER[Math.min(RATE_ORDER.indexOf(rate) + 1, RATE_ORDER.length - 1)])
      case 'slower':
        return changeRate(RATE_ORDER[Math.max(RATE_ORDER.indexOf(rate) - 1, 0)])
      case 'go': {
        speak(`Đang tìm đường đến ${command.place}.`, { remember: false })
        const trip = await findTripTo(command.place)
        if (trip) return openTrip(trip)
        return speak(
          `Chưa tìm được lộ trình đến ${command.place}. Hãy thử tên một trạm, bến xe, trường, bệnh viện hoặc chợ, ví dụ: ${KNOWN_DESTINATIONS.slice(0, 3).join(', ')}. Bạn cũng có thể nói: về nhà, xe sắp đến, yêu thích, gọi người thân.`,
        )
      }
    }
  }

  function listenForCommand() {
    buzz()
    const ok = start((text) => void runCommand(text))
    if (!ok) speak('Trình duyệt này chưa hỗ trợ nhận giọng nói. Hãy dùng các nút lớn trên màn hình.')
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <header className="flex items-center justify-between gap-3 border-b-4 border-foreground px-4 py-3">
        <AccessibilityToggle className="py-2 text-base" />
        <SwitchRoleButton tone="passenger" className="h-12 border-2 px-5 text-base" />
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
                <BigButton color="green" icon={House} label="Về nhà" hint="Tìm đường về nhà." onClick={() => openTrip(HOME_TRIP)} />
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
                <BigButton color="purple" icon={Volume2} label="Trợ giúp" hint="Nghe lại hướng dẫn vừa phát." onClick={repeatLastMessage} />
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
                    speak('Đổi số người thân. Hãy nhờ người bên cạnh nhập số mới.')
                  }}
                />
              </li>
            </ul>

            <button
              type="button"
              onClick={listenForCommand}
              aria-label={listening ? 'Đang nghe, hãy nói lệnh' : 'Nói lệnh. Ví dụ: về nhà, xe sắp đến, hoặc tên nơi muốn đến.'}
              aria-pressed={listening}
              className="relative mt-4 flex min-h-24 w-full items-center justify-center gap-4 overflow-hidden rounded-3xl bg-foreground p-4 text-white shadow-md focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/40"
            >
              {listening && <span className="absolute inset-0 animate-pulse bg-white/20" aria-hidden="true" />}
              <Mic className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
              <span className="text-left">
                <span className="block text-2xl font-extrabold leading-tight">{listening ? 'Đang nghe…' : 'Nói lệnh'}</span>
                <span className="block text-base font-medium text-white/85">
                  {transcript ? `Bạn nói: "${transcript}"` : supported ? '"Về nhà", "Xe sắp đến", "Đi chợ Bến Thành"' : 'Trình duyệt này chưa nhận giọng nói'}
                </span>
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

        {view.name === 'favorites' && <FavoritesView onSelect={openTrip} onBack={goHome} />}
        {view.name === 'navigate' && <NavigateView onFound={openTrip} onBack={goHome} />}
        {view.name === 'arrivals' && <ArrivalsView onFollow={openTrip} onBack={goHome} />}
        {view.name === 'trip' && <TripView trip={view.trip} onBack={goHome} />}
        {view.name === 'call-setup' && <CallSetupView onDone={goHome} onBack={goHome} />}
      </main>

      {/* What the voice is saying, in large print. A screen reader hears the voice already, so this is
          hidden from it unless the browser cannot speak. */}
      {caption && (
        <div aria-hidden={!silent} aria-live={silent ? 'assertive' : undefined} className="sticky bottom-0 bg-foreground px-4 py-3 text-white">
          <p className="line-clamp-3 text-lg font-bold leading-snug">{caption}</p>
        </div>
      )}
    </div>
  )
}
