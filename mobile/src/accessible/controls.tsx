import { useEffect, useRef, type ReactNode } from 'react'
import { AccessibilityInfo, ActivityIndicator, Animated, Pressable, View, type ViewInstance, type StyleProp, type ViewStyle } from 'react-native'
import { ArrowLeft, Mic, Volume2, type LucideIcon } from 'lucide-react-native'
import { T } from '~/components/ui'
import { buzz, waitForTitle } from '~/lib/speech'
import { A11Y, C, R, shadowMd, type A11yColor } from '~/lib/theme'
import { MIC_LABEL, useVoiceInput } from './voice-input'

/** The white or coloured rows with a thick black edge used on every screen of this mode. */
export function BigRow({ children, bg = C.white, label, onPress, selected, disabled, style }: { children: ReactNode; bg?: string; label: string; onPress: () => void; selected?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={() => {
        buzz()
        onPress()
      }}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: R.xl3, borderWidth: 4, borderColor: C.foreground, backgroundColor: bg, padding: 14, opacity: pressed || disabled ? 0.8 : 1 }, style]}
    >
      {children}
    </Pressable>
  )
}

/** A coloured square at the start of a row, with an icon, a number or a route. */
export function Tile({ color, icon: Icon, label }: { color: A11yColor; icon?: LucideIcon; label?: string }) {
  const c = A11Y[color]
  return (
    <View style={{ minWidth: 76, minHeight: 76, borderRadius: R.xl2, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
      {Icon && <Icon size={44} strokeWidth={2.4} color={c.fg} />}
      {label && (
        <T size={34} weight={800} color={c.fg} maxFontSizeMultiplier={1.2}>
          {label}
        </T>
      )}
    </View>
  )
}

export function Spinner({ color }: { color: string }) {
  return <ActivityIndicator size={48} color={color} />
}

const LONG_PRESS_MS = 2000

type BigButtonProps = { color: A11yColor; icon: LucideIcon; label: string; hint?: string; onPress: () => void; onLongPress?: () => void; longPressLabel?: string }

export function BigButton({ color, icon: Icon, label, hint, onPress, onLongPress, longPressLabel }: BigButtonProps) {
  const c = A11Y[color]
  const longPress = onLongPress && (() => {
    buzz([60, 60, 60])
    onLongPress()
  })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      // TalkBack users open the long-press action from its actions menu instead of holding the button.
      accessibilityActions={longPress ? [{ name: 'longpress', label: longPressLabel }] : undefined}
      onAccessibilityAction={(event) => event.nativeEvent.actionName === 'longpress' && longPress?.()}
      delayLongPress={LONG_PRESS_MS}
      onLongPress={longPress}
      onPress={() => {
        buzz()
        onPress()
      }}
      style={({ pressed }) => [{ flex: 1, minHeight: 140, borderRadius: R.xl3, padding: 12, gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg, transform: [{ scale: pressed ? 0.97 : 1 }] }, shadowMd]}
    >
      <Icon size={60} strokeWidth={2.4} color={c.fg} />
      <T size={23} weight={800} color={c.fg} maxFontSizeMultiplier={1.4} style={{ textAlign: 'center' }}>
        {label}
      </T>
    </Pressable>
  )
}

/** When the app opens, TalkBack first goes to the first button by itself, and only then can be moved. */
let opening = true

/** Put TalkBack on the new screen's title instead of leaving it on a button that is gone; the app's voice waits for it. */
export function useTitleFocus(title: string) {
  const heading = useRef<ViewInstance>(null)
  useEffect(() => {
    waitForTitle(title)
    const timer = setTimeout(() => heading.current && AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus'), opening ? 1500 : 150)
    opening = false
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return heading
}

export function BackBar({ title, onBack, onRepeat, backLabel = 'Quay lại màn hình chính' }: { title: string; onBack: () => void; onRepeat: () => void; backLabel?: string }) {
  const heading = useTitleFocus(title)
  const square = { width: 64, height: 64, borderRadius: R.xl2, alignItems: 'center', justifyContent: 'center' } as const
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={() => { buzz(); onBack() }} style={[square, { backgroundColor: C.foreground }]}>
        <ArrowLeft size={36} strokeWidth={2.6} color={C.white} />
      </Pressable>
      <View ref={heading} accessible accessibilityRole="header" accessibilityLabel={title} style={{ flex: 1 }}>
        <T size={27} weight={800} maxFontSizeMultiplier={1.3}>
          {title}
        </T>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Nghe lại" onPress={() => { buzz(); onRepeat() }} style={[square, { backgroundColor: C.purple }]}>
        <Volume2 size={36} strokeWidth={2.4} color={C.white} />
      </Pressable>
    </View>
  )
}

/** Fades in and out while listening. */
export function Pulse({ radius }: { radius: number }) {
  const opacity = useRef(new Animated.Value(0.1)).current
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.35, duration: 600, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.1, duration: 600, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [opacity])
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', inset: 0, borderRadius: radius, backgroundColor: C.white, opacity }} />
}

/** Shows that the microphone is on all the time. It need not be pressed; a press cuts in on the voice. */
export function OpenMicButton({ color }: { color: A11yColor }) {
  const { state, onMic } = useVoiceInput()
  return <MicButton listening={state === 'listening'} color={color} label={MIC_LABEL[state]} listeningLabel={MIC_LABEL.listening} onPress={onMic} />
}

export function MicButton({ listening, onPress, color, label, listeningLabel = 'Đang nghe…' }: { listening: boolean; onPress: () => void; color: A11yColor; label: string; listeningLabel?: string }) {
  const c = A11Y[color]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={listening ? 'Đang nghe, hãy nói' : label}
      onPress={() => {
        buzz()
        onPress()
      }}
      style={[{ width: 216, height: 216, borderRadius: R.full, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: c.bg }, shadowMd]}
    >
      {listening && <Pulse radius={R.full} />}
      <Mic size={92} strokeWidth={2.4} color={c.fg} />
      <T size={23} weight={800} color={c.fg} maxFontSizeMultiplier={1.2} style={{ textAlign: 'center', paddingHorizontal: 16 }}>
        {listening ? listeningLabel : label}
      </T>
    </Pressable>
  )
}
