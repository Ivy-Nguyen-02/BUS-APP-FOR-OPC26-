import type { TextStyle, ViewStyle } from 'react-native'

/** The web theme (app/globals.css) for React Native: its oklch colours as hex, its radii in dp. Change both together. */
export const C = {
  white: '#ffffff',
  foreground: '#0e1913',
  muted: '#f2f6f4',
  mutedForeground: '#54615a',
  border: '#dfe7e2',
  passenger: '#008c45',
  passengerSoft: '#dffae5',
  driver: '#0555b7',
  yellow: '#f7d22a',
  red: '#d40c1a',
  blue: '#1251cc',
  green: '#007f35',
  purple: '#762bb2',
  orange: '#fa8927',
  // Tailwind colours the web screens use next to the tokens.
  amber400: '#fbbf24',
  amber600: '#d97706',
  amber950: '#451a03',
  sky600: '#0284c7',
  slate600: '#475569',
} as const

export const R = { lg: 14, xl: 20, xl2: 25, xl3: 31, full: 999 } as const

export const FONTS = {
  400: 'BeVietnamPro_400Regular',
  500: 'BeVietnamPro_500Medium',
  600: 'BeVietnamPro_600SemiBold',
  700: 'BeVietnamPro_700Bold',
  800: 'BeVietnamPro_800ExtraBold',
} as const

export type Weight = keyof typeof FONTS

/** Room above and below for stacked Vietnamese marks (ế, ộ). */
export function text(size: number, weight: Weight = 400, color: string = C.foreground): TextStyle {
  return { fontFamily: FONTS[weight], fontSize: size, lineHeight: Math.round(size * 1.35), color }
}

export const shadow: ViewStyle = { boxShadow: '0 1px 3px rgba(14, 25, 19, 0.10)' }
export const shadowMd: ViewStyle = { boxShadow: '0 4px 8px rgba(14, 25, 19, 0.14)' }

export type A11yColor = 'yellow' | 'green' | 'blue' | 'orange' | 'purple' | 'red' | 'dark'
export const A11Y: Record<A11yColor, { bg: string; fg: string }> = {
  yellow: { bg: C.yellow, fg: C.foreground },
  green: { bg: C.green, fg: C.white },
  blue: { bg: C.blue, fg: C.white },
  orange: { bg: C.orange, fg: C.foreground },
  purple: { bg: C.purple, fg: C.white },
  red: { bg: C.red, fg: C.white },
  dark: { bg: C.foreground, fg: C.white },
}
