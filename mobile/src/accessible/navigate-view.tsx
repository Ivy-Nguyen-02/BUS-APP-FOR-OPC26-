import { useEffect, useRef, useState } from 'react'
import { TextInput, View } from 'react-native'
import { SAY } from '@/lib/guide-script'
import { T, Button } from '~/components/ui'
import { dialogueVoice, speak, useSpeechRecognition } from '~/lib/speech'
import { C, R, text } from '~/lib/theme'
import { BackBar, MicButton, OpenMicButton } from './controls'
import { useVoiceInput } from './voice-input'

/** `onSearch` opens the trip, or speaks why there is none and returns that sentence. */
export function NavigateView({ home, onSearch, onBack }: { /** Asks for a place near the rider's home, to be remembered. */ home: boolean; onSearch: (place: string) => Promise<string | null>; onBack: () => void }) {
  const { hears } = useVoiceInput()
  const { listening, transcript, start } = useSpeechRecognition()
  const [typed, setTyped] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  /** Counts the questions asked, so an old one does not open the microphone. */
  const asked = useRef(0)

  async function search(place: string) {
    asked.current++
    if (!place.trim()) return
    setProblem(null)
    setProblem(await onSearch(place))
  }

  function listen() {
    asked.current++
    setProblem(null)
    void start((heard) => void search(heard))
  }

  /** Asks, beeps, then listens, so the rider does not have to find the microphone button. */
  function ask() {
    // The microphone is on already, so the answer is heard as soon as the question has been read.
    if (hears) return speak(home ? SAY.homeAsk : SAY.whereToOpen, { asks: 'place' })
    if (!dialogueVoice.canListen()) return speak(home ? SAY.homeAskByHand : SAY.whereToByHand)
    const turn = ++asked.current
    speak(home ? `${SAY.homeAsk} ${SAY.afterTone}` : SAY.whereTo, {
      onEnd: () => {
        if (turn !== asked.current) return
        void dialogueVoice.cue().then(() => turn === asked.current && listen())
      },
    })
  }

  useEffect(() => {
    ask()
    return () => {
      asked.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home])

  return (
    <View style={{ gap: 20 }}>
      <BackBar title={home ? 'Nhà của bạn' : 'Dẫn đường'} onBack={onBack} onRepeat={ask} />
      {hears ? <OpenMicButton color="blue" /> : <MicButton listening={listening} color="blue" label="Nói nơi đến" onPress={listen} />}
      {transcript !== '' && (
        <T size={19} weight={700} style={{ textAlign: 'center' }}>
          Bạn nói: “{transcript}”
        </T>
      )}
      {problem && (
        <T size={19} weight={700} color={C.red} style={{ textAlign: 'center' }}>
          {problem}
        </T>
      )}
      <View style={{ gap: 10 }}>
        <TextInput
          accessibilityLabel="Hoặc nhập nơi muốn đến"
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={() => void search(typed)}
          returnKeyType="search"
          placeholder="Hoặc nhập địa chỉ, tên nơi"
          placeholderTextColor={C.mutedForeground}
          style={[text(19, 600), { lineHeight: undefined, minHeight: 64, borderRadius: R.xl2, borderWidth: 4, borderColor: C.foreground, paddingHorizontal: 16 }]}
        />
        <Button label="Tìm đường" onPress={() => void search(typed)} style={{ minHeight: 64, backgroundColor: C.blue, borderColor: C.blue }} />
      </View>
    </View>
  )
}
