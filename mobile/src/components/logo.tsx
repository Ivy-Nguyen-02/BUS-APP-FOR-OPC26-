import { Image } from 'react-native'

/** The logo; TalkBack skips it, since the name is always written beside it. */
export function Logo({ height }: { height: number }) {
  return <Image source={require('../../assets/logo.png')} style={{ height, width: Math.round((height * 480) / 401) }} resizeMode="contain" accessible={false} importantForAccessibility="no" />
}
