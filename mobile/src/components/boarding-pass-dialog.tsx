import { useEffect } from 'react'
import { Modal, ScrollView, View } from 'react-native'
import * as Brightness from 'expo-brightness'
import { useKeepAwake } from 'expo-keep-awake'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'
import { BusFront, ShieldAlert, X } from 'lucide-react-native'
import type { BoardingPass } from '@/lib/boarding-pass'
import { riderBadges } from '@/lib/rider'
import { useTitleFocus } from '~/accessible/controls'
import { C, R, shadowMd } from '~/lib/theme'
import { Button, T } from './ui'

type Props = { pass: BoardingPass; route?: string; onClose: () => void; /** Large button for visually impaired riders. */ large?: boolean }

const BADGE = { green: { bg: '#d1fae5', fg: '#065f46' }, blue: { bg: '#e0f2fe', fg: '#075985' }, amber: { bg: '#fef3c7', fg: '#78350f' } } as const

/** The rider's QR code over the whole screen, ready for the scanner as they step onto the bus. The web's BoardingPassDialog. */
export function BoardingPassDialog({ pass, route, onClose, large }: Props) {
  const insets = useSafeAreaInsets()
  useKeepAwake()
  const heading = useTitleFocus(`Mã QR để lên xe ${route ?? ''}`)
  // Scanners read a dim screen badly. Only this app gets brighter, and only while the code is open.
  useEffect(() => {
    Brightness.setBrightnessAsync(1).catch(() => {})
    return () => {
      Brightness.restoreSystemBrightnessAsync().catch(() => {})
    }
  }, [])
  return (
    <Modal visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <StatusBar style="light" />
      <View accessibilityViewIsModal style={{ flex: 1, backgroundColor: C.passenger }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }}>
          {route && (
            <View ref={heading} accessible accessibilityRole="header" accessibilityLabel={`Mã QR để lên xe ${route}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <BusFront size={24} color={C.white} />
              <T size={20} weight={800} color={C.white}>
                Lên xe {route}
              </T>
            </View>
          )}
          <View style={[{ width: '100%', maxWidth: 384, borderRadius: R.xl3, backgroundColor: C.white, padding: 24, alignItems: 'center' }, shadowMd]}>
            <T size={14} weight={600} color={C.mutedForeground} style={{ textTransform: 'uppercase' }}>
              Mã QR đi xe buýt
            </T>
            <T size={24} weight={800} style={{ textAlign: 'center' }}>
              {pass.fullName}
            </T>
            <T size={14} color={C.mutedForeground}>
              {pass.sample ? 'Chỉ để xem thử trên xe mô phỏng' : `CCCD •••• •••• ${pass.cccdLast4}`}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 10 }}>
              {riderBadges(pass).map((b) => (
                <View key={b.label} style={{ borderRadius: R.full, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: BADGE[b.tone].bg }}>
                  <T size={12} weight={700} color={BADGE[b.tone].fg}>
                    {b.label}
                  </T>
                </View>
              ))}
            </View>
            <View accessible accessibilityRole="image" accessibilityLabel={pass.sample ? 'Mã QR mẫu' : `Mã QR CCCD của ${pass.fullName}`} style={{ width: '100%', maxWidth: 280, aspectRatio: 1, marginTop: 16 }}>
              <SvgXml xml={pass.svg} width="100%" height="100%" />
            </View>
            <T size={14} weight={500} style={{ marginTop: 12, textAlign: 'center' }}>
              {pass.sample ? 'Đăng nhập và liên kết CCCD để có mã đi xe thật' : 'Đưa mã này vào máy quét khi lên xe'}
            </T>
          </View>
          {!pass.sample && <View style={{ flexDirection: 'row', gap: 8, maxWidth: 384 }}>
            <ShieldAlert size={16} color={C.white} />
            <T size={12} color={C.white} style={{ flex: 1 }}>
              Mã này chứa thông tin trên CCCD của bạn. Không chụp màn hình hay gửi cho người khác.
            </T>
          </View>}
          <Button label="Đóng mã QR" icon={X} tone="outline" labelSize={large ? 24 : 16} onPress={onClose} style={{ width: '100%', maxWidth: 384, minHeight: large ? 80 : 56, borderColor: C.white }} />
        </ScrollView>
      </View>
    </Modal>
  )
}
