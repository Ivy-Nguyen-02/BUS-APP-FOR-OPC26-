import { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { CheckCircle2, HandHelping, X } from 'lucide-react-native'
import type { Trip } from '@/lib/bus-data'
import { T } from '~/components/ui'
import { api } from '~/lib/api'
import { speak } from '~/lib/speech'
import { useAssistanceRequest, type AssistanceRequestRef } from '~/lib/store'
import { C, R } from '~/lib/theme'
import { BigRow, Spinner } from './controls'

type Status = 'pending' | 'acknowledged' | 'cancelled' | 'expired'
const POLL_MS = 4000

/** True once the server no longer has the request open. */
async function cancelRequest(request: AssistanceRequestRef) {
  try {
    const res = await api(`/api/assistance/${request.id}`, { method: 'DELETE', headers: { 'x-assistance-token': request.token } })
    return res.ok || res.status === 404
  } catch {
    return false
  }
}

/** Lets a visually impaired rider ask the driver for boarding help at the trip's boarding stop. */
export function AssistanceRequest({ trip }: { trip: Trip }) {
  const [request, setRequest] = useAssistanceRequest()
  const [status, setStatus] = useState<Status | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const announced = useRef<number | null>(null)
  const forThisTrip = request !== null && request.stopId === trip.fromStopId && request.routeNumber === trip.route

  // Follow the request until the driver confirms it, or it is cancelled or expires.
  useEffect(() => {
    if (!request) return setStatus(null)
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    async function poll(current: AssistanceRequestRef) {
      try {
        const res = await api(`/api/assistance/${current.id}`, { headers: { 'x-assistance-token': current.token } })
        if (cancelled) return
        if (res.status === 404) return setRequest(null)
        if (res.ok) {
          const next = ((await res.json()) as { status: Status }).status
          if (cancelled) return
          setStatus(next)
          if (next === 'acknowledged' && announced.current !== current.id) {
            announced.current = current.id
            speak(`Tài xế xe số ${current.routeNumber} đã nhận yêu cầu. Tài xế sẽ hỗ trợ bạn lên xe tại trạm ${current.stopName}.`)
          }
          if (next !== 'pending') return
        }
      } catch {
        // Network error: try again on the next tick.
      }
      if (!cancelled) timer = setTimeout(() => void poll(current), POLL_MS)
    }
    void poll(request)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [request, setRequest])

  async function send() {
    setSending(true)
    setError(null)
    let message = 'Không gửi được yêu cầu. Hãy kiểm tra mạng.'
    try {
      if (request) await cancelRequest(request)
      const res = await api('/api/assistance', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stopId: trip.fromStopId, routeNumber: trip.route }) })
      const data = (await res.json()) as AssistanceRequestRef & { error?: string }
      if (res.ok) {
        announced.current = null
        setStatus('pending')
        setRequest(data)
        speak(`Đã gửi yêu cầu hỗ trợ đến tài xế xe số ${trip.route} tại trạm ${data.stopName}. Ứng dụng sẽ báo khi tài xế xác nhận.`)
        return
      }
      message = data.error ?? message
    } catch {
      // Offline: the message above.
    } finally {
      setSending(false)
    }
    setError(message)
    speak(`${message} Vui lòng thử lại.`)
  }

  async function cancel() {
    if (!request) return
    if (!(await cancelRequest(request))) return speak('Chưa huỷ được yêu cầu. Hãy kiểm tra mạng rồi thử lại.')
    setRequest(null)
    speak('Đã huỷ yêu cầu hỗ trợ.')
  }

  if (!forThisTrip || status === 'expired' || status === 'cancelled') {
    return (
      <View style={{ gap: 8 }}>
        <BigRow bg={C.orange} label="Nhờ tài xế hỗ trợ lên xe" disabled={sending} onPress={() => void send()}>
          {sending ? <Spinner color={C.white} /> : <HandHelping size={46} strokeWidth={2.4} color={C.white} />}
          <T size={22} weight={800} color={C.white} style={{ flex: 1 }}>
            Nhờ tài xế hỗ trợ lên xe
          </T>
        </BigRow>
        {forThisTrip && status === 'expired' && (
          <T size={17} weight={700}>
            Yêu cầu trước đã hết hạn. Nhấn nút cam để gửi lại.
          </T>
        )}
        {error && (
          <T size={17} weight={700} color={C.red}>
            {error}
          </T>
        )}
      </View>
    )
  }

  const acknowledged = status === 'acknowledged'
  const fg = acknowledged ? C.white : C.foreground
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: R.xl3, borderWidth: 4, borderColor: C.foreground, padding: 14, backgroundColor: acknowledged ? C.green : C.yellow }}>
      {acknowledged ? <CheckCircle2 size={46} strokeWidth={2.4} color={fg} /> : <Spinner color={fg} />}
      <View style={{ flex: 1 }} accessible>
        <T size={19} weight={800} color={fg}>
          {acknowledged ? 'Tài xế đã nhận yêu cầu hỗ trợ' : 'Đã gửi, đang chờ tài xế xác nhận…'}
        </T>
        <T size={16} weight={700} color={fg}>
          Trạm {request.stopName}
        </T>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Huỷ yêu cầu hỗ trợ" onPress={() => void cancel()} style={{ width: 56, height: 56, borderRadius: R.xl2, borderWidth: 4, borderColor: fg, alignItems: 'center', justifyContent: 'center' }}>
        <X size={30} color={fg} />
      </Pressable>
    </View>
  )
}
