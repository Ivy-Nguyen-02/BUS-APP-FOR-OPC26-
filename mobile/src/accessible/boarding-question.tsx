import { useEffect, useRef } from 'react'
import { AccessibilityInfo, Modal, Pressable, View, type ViewInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Check, X, type LucideIcon } from 'lucide-react-native'
import type { Answer, DialogueStage } from '@/lib/boarding-dialogue'
import { T } from '~/components/ui'
import { C } from '~/lib/theme'

/** Two half-screen buttons shown while the voice asks; they work at any moment, and alone when speech does not. */
export function BoardingQuestion({ route, stage, simulated, onAnswer }: { route: string; stage: DialogueStage; simulated: boolean; onAnswer: (answer: Answer) => void }) {
  const insets = useSafeAreaInsets()
  // Put TalkBack on the line between the buttons, so it does not start by reading an answer aloud.
  const line = useRef<ViewInstance>(null)
  useEffect(() => {
    const timer = setTimeout(() => line.current && AccessibilityInfo.sendAccessibilityEvent(line.current, 'focus'), 150)
    return () => clearTimeout(timer)
  }, [])
  const status = `${stage === 'listening' ? 'Đang nghe…' : stage === 'asking' ? 'Hãy nghe câu hỏi' : 'Chạm một nửa màn hình'}${simulated ? ' · Mô phỏng' : ''}`
  return (
    // The back button means "not this bus", like the lower half.
    <Modal visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => onAnswer('no')}>
      <View accessibilityViewIsModal style={{ flex: 1 }}>
        <Half icon={Check} title="XÁC NHẬN" detail={`Lên xe số ${route}`} label={`Xác nhận lên xe số ${route}`} bg={C.yellow} fg={C.foreground} inset={{ paddingTop: insets.top }} onPress={() => onAnswer('yes')} />
        <View ref={line} accessible accessibilityLabel={status} accessibilityLiveRegion="polite" style={{ backgroundColor: C.white, paddingHorizontal: 16, paddingVertical: 12 }}>
          <T size={23} weight={800} maxFontSizeMultiplier={1.3} style={{ textAlign: 'center' }}>
            {status}
          </T>
        </View>
        <Half icon={X} title="HỦY / BỎ QUA" detail="Chờ chuyến sau" label={`Hủy, bỏ qua xe số ${route}`} bg={C.foreground} fg={C.white} inset={{ paddingBottom: insets.bottom }} onPress={() => onAnswer('no')} />
      </View>
    </Modal>
  )
}

type HalfProps = { icon: LucideIcon; title: string; detail: string; label: string; bg: string; fg: string; inset: { paddingTop?: number; paddingBottom?: number }; onPress: () => void }

function Half({ icon: Icon, title, detail, label, bg, fg, inset, onPress }: HalfProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: bg, opacity: pressed ? 0.8 : 1 }, inset]}
    >
      <Icon size={92} strokeWidth={3} color={fg} />
      <T size={34} weight={800} color={fg} maxFontSizeMultiplier={1.3} style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T size={23} weight={800} color={fg} maxFontSizeMultiplier={1.3} style={{ textAlign: 'center' }}>
        {detail}
      </T>
    </Pressable>
  )
}
