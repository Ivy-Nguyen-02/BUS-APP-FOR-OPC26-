import { useState } from 'react'
import { ScrollView, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Server } from 'lucide-react-native'
import { checkServer, getServerUrl, parseServerUrl } from '~/lib/api'
import { useBack } from '~/lib/hooks'
import { serverUrlStore } from '~/lib/store'
import { C, R, text } from '~/lib/theme'
import { Button, Card, T } from './ui'

/** Where the app finds the SmartBus server. Shown first when none is built in, and from the footer. */
export function ServerScreen({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [value, setValue] = useState(getServerUrl() ?? '')
  const [state, setState] = useState<'idle' | 'checking' | 'bad-address' | 'no-answer'>('idle')
  useBack(Boolean(onCancel), () => onCancel?.())

  async function save() {
    const url = parseServerUrl(value)
    if (!url) return setState('bad-address')
    setState('checking')
    if (!(await checkServer(url))) return setState('no-answer')
    serverUrlStore.set(url)
    onDone()
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.muted }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 16 }} keyboardShouldPersistTaps="handled">
        <Card style={{ padding: 20, gap: 14 }}>
          <View style={{ width: 44, height: 44, borderRadius: R.xl, backgroundColor: C.passengerSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Server size={22} color={C.passenger} />
          </View>
          <T size={24} weight={800} accessibilityRole="header">
            Địa chỉ máy chủ
          </T>
          <T size={14} color={C.mutedForeground}>
            Nhập địa chỉ máy đang chạy web SmartBus. Khi thử tại chỗ, điện thoại và máy tính phải chung Wi-Fi.
          </T>
          <TextInput
            accessibilityLabel="Địa chỉ máy chủ"
            value={value}
            onChangeText={(next) => {
              setValue(next)
              setState('idle')
            }}
            onSubmitEditing={save}
            placeholder="192.168.1.10:3000"
            placeholderTextColor={C.mutedForeground}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={[text(16), { lineHeight: undefined, minHeight: 48, borderRadius: R.xl, backgroundColor: C.muted, paddingHorizontal: 14 }]}
          />
          {(state === 'bad-address' || state === 'no-answer') && (
            <T size={14} weight={600} color={C.red} accessibilityLiveRegion="assertive">
              {state === 'bad-address' ? 'Địa chỉ chưa đúng. Ví dụ: 192.168.1.10:3000' : 'Không có máy chủ SmartBus nào trả lời ở địa chỉ này.'}
            </T>
          )}
          <Button label={state === 'checking' ? 'Đang kiểm tra…' : 'Lưu và kết nối'} onPress={save} disabled={state === 'checking'} />
          {onCancel && <Button label="Đóng" tone="outline" onPress={onCancel} />}
        </Card>
      </ScrollView>
    </SafeAreaView>
  )
}
