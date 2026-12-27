import { useEffect, type RefObject } from 'react'
import { Pressable, View } from 'react-native'
import { CheckCircle2, HandHelping, X } from 'lucide-react-native'
import { helpDetail, helpTitle, useAssistance, type HelpControls, type Pickup } from '@/lib/use-assistance'
import { T } from '~/components/ui'
import { api } from '~/lib/api'
import { speak } from '~/lib/speech'
import { useAssistanceRequest } from '~/lib/store'
import { C, R } from '~/lib/theme'
import { BigRow, Spinner } from './controls'

type Props = {
  /** Null while the rider is not waiting for a bus. */
  pickup: Pickup | null
  /** Something to tell the rider once the voice is free. */
  onNews: (text: string) => void
  controls: RefObject<HelpControls | null>
}

/** Shows whether a driver has been asked to help the rider board. It is asked by itself; the rider can call it off. */
export function AssistanceRequest({ pickup, onNews, controls }: Props) {
  const stored = useAssistanceRequest()
  const [request] = stored
  const { active, asking, status, error, ask, cancel } = useAssistance({ pickup, stored, api, speak, onNews })

  useEffect(() => {
    controls.current = pickup ? { ask, cancel: (quiet) => void cancel(quiet) } : null
    return () => {
      controls.current = null
    }
  })

  if (!pickup) return null
  if (!active && !asking) {
    return (
      <View style={{ gap: 8 }}>
        <BigRow bg={C.orange} label="Nhờ tài xế hỗ trợ lên xe" onPress={() => ask()}>
          <HandHelping size={46} strokeWidth={2.4} color={C.white} />
          <T size={22} weight={800} color={C.white} style={{ flex: 1 }}>
            Nhờ tài xế hỗ trợ lên xe
          </T>
        </BigRow>
        {error && (
          <T size={17} weight={700} color={C.red}>
            {error}
          </T>
        )}
      </View>
    )
  }

  const acknowledged = active && status === 'acknowledged'
  const fg = acknowledged ? C.white : C.foreground
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: R.xl3, borderWidth: 4, borderColor: C.foreground, padding: 14, backgroundColor: acknowledged ? C.green : C.yellow }}>
      {acknowledged ? <CheckCircle2 size={46} strokeWidth={2.4} color={fg} /> : asking ? <Spinner color={fg} /> : <HandHelping size={46} strokeWidth={2.4} color={fg} />}
      <View style={{ flex: 1 }} accessible>
        <T size={19} weight={800} color={fg}>
          {helpTitle(asking, acknowledged)}
        </T>
        {active && (
          <T size={16} weight={700} color={fg}>
            {helpDetail(request!.stopName, acknowledged)}
          </T>
        )}
      </View>
      {active && (
        <Pressable accessibilityRole="button" accessibilityLabel="Huỷ yêu cầu hỗ trợ" onPress={() => void cancel()} style={{ width: 64, height: 64, borderRadius: R.xl2, borderWidth: 4, borderColor: fg, alignItems: 'center', justifyContent: 'center' }}>
          <X size={30} color={fg} />
        </Pressable>
      )}
    </View>
  )
}
