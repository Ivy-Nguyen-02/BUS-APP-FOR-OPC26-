'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, HandHelping, Loader2, X } from 'lucide-react'
import type { Trip } from '@/lib/bus-data'
import { useAssistanceRequest, type AssistanceRequestRef } from '@/lib/persistent-store'
import { speak } from '@/lib/speech'
import { cn } from '@/lib/utils'

type Status = 'pending' | 'acknowledged' | 'cancelled' | 'expired'
const POLL_MS = 4000

async function cancelRequest(request: AssistanceRequestRef) {
  await fetch(`/api/assistance/${request.id}`, {
    method: 'DELETE',
    headers: { 'x-assistance-token': request.token },
  }).catch(() => {})
}

/** Lets a visually impaired rider ask the driver for boarding help at the trip's boarding stop. */
export function AssistanceRequest({ trip }: { trip: Trip }) {
  const [request, setRequest] = useAssistanceRequest()
  const [status, setStatus] = useState<Status | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const announced = useRef<number | null>(null)

  const forThisTrip = request && request.stopId === trip.fromStopId && request.routeNumber === trip.route

  // Follow the request until the driver confirms it, or it is cancelled or expires.
  useEffect(() => {
    if (!request) {
      setStatus(null)
      return
    }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    async function poll() {
      try {
        const res = await fetch(`/api/assistance/${request!.id}`, {
          headers: { 'x-assistance-token': request!.token },
          cache: 'no-store',
        })
        if (cancelled) return
        if (res.status === 404) {
          setRequest(null)
          return
        }
        if (res.ok) {
          const next = ((await res.json()) as { status: Status }).status
          setStatus(next)
          if (next === 'acknowledged' && announced.current !== request!.id) {
            announced.current = request!.id
            speak(`Tài xế xe số ${request!.routeNumber} đã nhận yêu cầu. Tài xế sẽ hỗ trợ bạn lên xe tại trạm ${request!.stopName}.`)
          }
          if (next !== 'pending') return
        }
      } catch {
        // Network error: try again on the next tick.
      }
      if (!cancelled) timer = setTimeout(poll, POLL_MS)
    }
    poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [request, setRequest])

  async function send() {
    setSending(true)
    setError(null)
    try {
      if (request) await cancelRequest(request)
      const res = await fetch('/api/assistance', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ stopId: trip.fromStopId, routeNumber: trip.route }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Không gửi được yêu cầu.')
      announced.current = null
      setStatus('pending')
      setRequest(data as AssistanceRequestRef)
      speak(`Đã gửi yêu cầu hỗ trợ đến tài xế xe số ${trip.route} tại trạm ${data.stopName}. Ứng dụng sẽ báo khi tài xế xác nhận.`)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Không gửi được yêu cầu.'
      setError(message)
      speak(message + ' Vui lòng thử lại.')
    } finally {
      setSending(false)
    }
  }

  async function cancel() {
    if (!request) return
    await cancelRequest(request)
    setRequest(null)
    speak('Đã huỷ yêu cầu hỗ trợ.')
  }

  const active = forThisTrip && (status === 'pending' || status === 'acknowledged' || status === null)

  if (!active) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={send}
          disabled={sending}
          className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-a11y-orange p-4 text-left text-white focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30 disabled:opacity-80"
        >
          {sending ? (
            <Loader2 className="size-12 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <HandHelping className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
          )}
          <span className="text-2xl font-extrabold leading-tight">Nhờ tài xế hỗ trợ lên xe</span>
        </button>
        {forThisTrip && status === 'expired' && (
          <p className="text-lg font-bold">Yêu cầu trước đã hết hạn. Nhấn nút cam để gửi lại.</p>
        )}
        {error && (
          <p role="alert" className="text-lg font-bold text-red-700">
            {error}
          </p>
        )}
      </div>
    )
  }

  const acknowledged = status === 'acknowledged'
  return (
    <div
      role="status"
      className={cn(
        'flex items-center gap-4 rounded-3xl border-4 border-foreground p-4',
        acknowledged ? 'bg-a11y-green text-white' : 'bg-a11y-yellow text-foreground',
      )}
    >
      {acknowledged ? (
        <CheckCircle2 className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
      ) : (
        <Loader2 className="size-12 shrink-0 animate-spin" aria-hidden="true" />
      )}
      <p className="flex-1 text-xl font-extrabold leading-tight">
        {acknowledged ? 'Tài xế đã nhận yêu cầu hỗ trợ' : 'Đã gửi, đang chờ tài xế xác nhận…'}
        <span className="block text-base font-bold">Trạm {request!.stopName}</span>
      </p>
      <button
        type="button"
        onClick={cancel}
        aria-label="Huỷ yêu cầu hỗ trợ"
        className="flex size-14 shrink-0 items-center justify-center rounded-2xl border-4 border-current"
      >
        <X className="size-8" aria-hidden="true" />
      </button>
    </div>
  )
}
