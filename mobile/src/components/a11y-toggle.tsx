import { Pressable, View } from 'react-native'
import { createLucideIcon } from 'lucide-react-native'
import { BLIND_ICON } from '@/lib/blind-icon'
import { SAY } from '@/lib/guide-script'
import { buzz, speak } from '~/lib/speech'
import { useAccessibilityMode } from '~/lib/store'
import { C, R } from '~/lib/theme'

const BlindIcon = createLucideIcon('blind', BLIND_ICON)

/** Switches between the normal screens and the large-button, spoken ones. */
export function AccessibilityToggle() {
  const [enabled, setEnabled] = useAccessibilityMode()
  function toggle() {
    buzz()
    setEnabled(!enabled)
    // The other mode greets the rider itself. Pressed by mistake, this one would leave them in silence.
    if (enabled) speak(SAY.modeOff)
  }
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: enabled }}
      accessibilityLabel="Chế độ hỗ trợ người khiếm thị"
      onPress={toggle}
      style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: R.full, borderWidth: 2, borderColor: enabled ? C.blue : C.border, backgroundColor: enabled ? C.blue : C.white, paddingLeft: 8, paddingRight: 8 }}
    >
      <View style={{ width: 28, height: 28, borderRadius: R.full, alignItems: 'center', justifyContent: 'center', backgroundColor: enabled ? C.white : C.blue }}>
        <BlindIcon size={16} color={enabled ? C.blue : C.white} />
      </View>
      <View style={{ width: 44, height: 24, borderRadius: R.full, padding: 2, backgroundColor: enabled ? 'rgba(255,255,255,0.3)' : 'rgba(84,97,90,0.3)', alignItems: enabled ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 20, height: 20, borderRadius: R.full, backgroundColor: C.white }} />
      </View>
    </Pressable>
  )
}
