import { useState } from 'react'
import { TextInput, View } from 'react-native'
import { T, Button } from '~/components/ui'
import { speak, useSpeechRecognition } from '~/lib/speech'
import { C, R, text } from '~/lib/theme'
import { BackBar, MicButton } from './controls'

export const NAVIGATE_INTRO = 'Dẫn đường. Nhấn nút micro lớn ở giữa màn hình, sau đó nói tên nơi bạn muốn đến.'

/** `onSearch` opens the trip, or speaks why there is none and returns that sentence. */
export function NavigateView({ onSearch, onBack }: { onSearch: (place: string) => Promise<string | null>; onBack: () => void }) {
  const { listening, transcript, start } = useSpeechRecognition()
  const [typed, setTyped] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  async function search(place: string) {
    if (!place.trim()) return
    setProblem(null)
    setProblem(await onSearch(place))
  }

  return (
    <View style={{ gap: 20 }}>
      <BackBar title="Dẫn đường" onBack={onBack} onRepeat={() => speak(NAVIGATE_INTRO)} />
      <MicButton
        listening={listening}
        color="blue"
        label="Nói nơi đến"
        onPress={() => {
          setProblem(null)
          void start((heard) => void search(heard))
        }}
      />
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
          placeholder="Hoặc nhập nơi muốn đến"
          placeholderTextColor={C.mutedForeground}
          style={[text(19, 600), { lineHeight: undefined, minHeight: 64, borderRadius: R.xl2, borderWidth: 4, borderColor: C.foreground, paddingHorizontal: 16 }]}
        />
        <Button label="Tìm đường" onPress={() => void search(typed)} style={{ minHeight: 64, backgroundColor: C.blue, borderColor: C.blue }} />
      </View>
    </View>
  )
}
