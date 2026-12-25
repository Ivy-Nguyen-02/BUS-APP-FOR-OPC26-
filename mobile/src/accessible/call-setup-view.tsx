import { useState } from 'react'
import { Linking, Pressable, TextInput, View } from 'react-native'
import { Check, Headset } from 'lucide-react-native'
import { T } from '~/components/ui'
import { buzz, speak } from '~/lib/speech'
import { useEmergencyContact } from '~/lib/store'
import { C, R, shadowMd, text } from '~/lib/theme'
import { BackBar } from './controls'

const INTRO = 'Lưu số người thân. Nhập tên và số điện thoại, sau đó nhấn nút Lưu màu xanh lá ở cuối màn hình.'
const BUS_HOTLINE = '1022'

export function CallSetupView({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [contact, setContact] = useEmergencyContact()
  const [name, setName] = useState(contact?.name ?? '')
  const [phone, setPhone] = useState(contact?.phone ?? '')
  const [error, setError] = useState('')
  const field = [text(22, 600), { lineHeight: undefined, minHeight: 64, borderRadius: R.xl2, borderWidth: 4, borderColor: C.foreground, paddingHorizontal: 16 }]

  function save() {
    buzz()
    const digits = phone.replace(/[^\d+]/g, '')
    if (!/^\+?\d{9,12}$/.test(digits)) {
      setError('Số điện thoại chưa đúng')
      return speak('Số điện thoại chưa đúng. Vui lòng nhập lại.')
    }
    const savedName = name.trim() || 'Người thân'
    setContact({ name: savedName, phone: digits })
    speak(`Đã lưu số của ${savedName}. Nhấn nút đỏ Gọi người thân để gọi.`, { onEnd: onDone })
  }

  return (
    <View style={{ gap: 18 }}>
      <BackBar title="Số người thân" onBack={onBack} onRepeat={() => speak(INTRO)} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Gọi tổng đài xe buýt, số ${BUS_HOTLINE.split('').join(' ')}`}
        onPress={() => {
          speak('Đang gọi tổng đài xe buýt.', { remember: false })
          Linking.openURL(`tel:${BUS_HOTLINE}`).catch(() => speak('Điện thoại này không gọi được.'))
        }}
        style={[{ flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: R.xl3, backgroundColor: C.red, padding: 16 }, shadowMd]}
      >
        <View style={{ width: 64, height: 64, borderRadius: R.full, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
          <Headset size={36} color={C.red} />
        </View>
        <View style={{ flex: 1 }}>
          <T size={19} weight={800} color={C.white}>
            Tổng đài xe buýt
          </T>
          <T size={28} weight={800} color={C.white}>
            {BUS_HOTLINE}
          </T>
        </View>
      </Pressable>

      <View style={{ gap: 8 }}>
        <T size={22} weight={800}>
          Tên
        </T>
        <TextInput accessibilityLabel="Tên người thân" value={name} onChangeText={setName} placeholder="Ví dụ: Con gái" placeholderTextColor={C.mutedForeground} style={field} />
      </View>
      <View style={{ gap: 8 }}>
        <T size={22} weight={800}>
          Số điện thoại
        </T>
        <TextInput
          accessibilityLabel="Số điện thoại người thân"
          value={phone}
          onChangeText={(next) => {
            setPhone(next)
            setError('')
          }}
          keyboardType="phone-pad"
          placeholder="09xx xxx xxx"
          placeholderTextColor={C.mutedForeground}
          style={field}
        />
        {error !== '' && (
          <T size={19} weight={700} color={C.red}>
            {error}
          </T>
        )}
      </View>
      <Pressable accessibilityRole="button" onPress={save} style={[{ minHeight: 96, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: R.xl3, backgroundColor: C.green }, shadowMd]}>
        <Check size={46} strokeWidth={3} color={C.white} />
        <T size={28} weight={800} color={C.white}>
          Lưu
        </T>
      </Pressable>
    </View>
  )
}
