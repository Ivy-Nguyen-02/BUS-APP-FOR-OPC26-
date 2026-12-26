import type { ReactNode } from 'react'
import { Pressable, Text, View, type PressableProps, type StyleProp, type TextProps, type ViewStyle } from 'react-native'
import type { LucideIcon } from 'lucide-react-native'
import { C, R, shadow, text, type Weight } from '~/lib/theme'

type TProps = TextProps & { size?: number; weight?: Weight; color?: string }

/** Text in the app's typeface. Grows with the phone's font size setting. */
export function T({ size = 16, weight = 400, color, style, ...props }: TProps) {
  return <Text {...props} style={[text(size, weight, color), style]} />
}

export function RouteBadge({ number, large }: { number: string; large?: boolean }) {
  return (
    <View style={{ alignSelf: large ? 'flex-start' : 'auto', minWidth: large ? 48 : 40, minHeight: large ? 36 : 28, paddingHorizontal: 8, borderRadius: R.lg - 3, backgroundColor: C.passenger, alignItems: 'center', justifyContent: 'center' }}>
      <T size={large ? 16 : 14} weight={700} color={C.white}>
        {number}
      </T>
    </View>
  )
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ borderRadius: R.xl2, borderWidth: 1, borderColor: C.border, backgroundColor: C.white }, shadow, style]}>{children}</View>
}

/** The dashed box for empty, loading and error messages. */
export function Notice({ children, action, onAction }: { children: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ borderRadius: R.xl2, borderWidth: 1, borderStyle: 'dashed', borderColor: C.border, padding: 24, gap: 12, alignItems: 'center' }}>
      <T size={14} color={C.mutedForeground} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
        {children}
      </T>
      {action && onAction && <Button label={action} onPress={onAction} tone="outline" />}
    </View>
  )
}

type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  label: string
  icon?: LucideIcon
  tone?: 'primary' | 'outline' | 'muted' | 'dark'
  labelSize?: number
  style?: StyleProp<ViewStyle>
}

const TONES = {
  primary: { bg: C.passenger, fg: C.white, border: C.passenger },
  outline: { bg: C.white, fg: C.foreground, border: C.border },
  muted: { bg: C.muted, fg: C.foreground, border: C.muted },
  dark: { bg: C.foreground, fg: C.white, border: C.foreground },
} as const

export function Button({ label, icon: Icon, tone = 'primary', labelSize = 14, style, disabled, ...props }: ButtonProps) {
  const t = TONES[tone]
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      {...props}
      style={({ pressed }) => [
        { minHeight: 48, borderRadius: R.xl, borderWidth: 1, borderColor: t.border, backgroundColor: t.bg, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.6 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {Icon && <Icon size={labelSize + 4} color={t.fg} />}
      <T size={labelSize} weight={600} color={t.fg} style={{ flexShrink: 1, textAlign: 'center' }}>
        {label}
      </T>
    </Pressable>
  )
}
