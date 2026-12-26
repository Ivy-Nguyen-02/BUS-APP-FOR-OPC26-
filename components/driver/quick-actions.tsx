'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { CheckCircle2, Loader2, Siren, TriangleAlert, X } from 'lucide-react'
import { sendSosAlert } from '@/app/tai-xe/actions'
import type { LatLng } from '@/lib/bus-data'
import { useDriverShifts } from '@/lib/driver-shift'
import { pushSosToInbox } from '@/lib/sos-inbox'
import { tryAction } from '@/lib/try-action'
import { cn } from '@/lib/utils'

const HOLD_MS = 2000

type Feedback = { ok: boolean; message: string; detail?: string }

export function QuickActions({ position }: { position: LatLng | null }) {
  const [pending, startTransition] = useTransition()
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [holdProgress, setHoldProgress] = useState(0)
  const holdStart = useRef<number | null>(null)
  const frame = useRef<number | null>(null)
  const positionRef = useRef(position)
  const { current: shift } = useDriverShifts()

  useEffect(() => {
    positionRef.current = position
  }, [position])

  useEffect(() => () => {
    if (frame.current) cancelAnimationFrame(frame.current)
  }, [])

  function sendSos() {
    const coords = positionRef.current
    startTransition(async () => {
      const res = await tryAction(() => sendSosAlert(coords), { ok: false, error: 'Mất mạng, chưa gửi được SOS' })
      if (!res.ok) {
        setFeedback({ ok: false, message: res.error, detail: 'Trung tâm chưa nhận được. Bạn nhấn giữ lại nút SOS, hoặc gọi điện ngay cho trung tâm.' })
        if ('vibrate' in navigator) navigator.vibrate([600, 150, 600])
        return
      }
      pushSosToInbox({
        id: res.ticket,
        busId: null,
        plate: shift?.vehicle ?? res.vehicle,
        routeDisplay: (shift?.route ?? res.route).padStart(2, '0'),
        driver: res.driver,
        position: coords,
        at: Date.parse(res.sentAt),
        source: 'driver',
      })
      setFeedback({
        ok: true,
        message: 'Đã phát tín hiệu SOS về trung tâm',
        detail: coords
          ? `Mã ${res.ticket} · Tọa độ ${coords[0].toFixed(5)}, ${coords[1].toFixed(5)}`
          : `Mã ${res.ticket} · Chưa có tọa độ GPS, trung tâm sẽ gọi lại để xác định vị trí`,
      })
      if ('vibrate' in navigator) navigator.vibrate([200, 100, 200])
    })
  }

  function tick() {
    if (holdStart.current === null) return
    const progress = Math.min(1, (performance.now() - holdStart.current) / HOLD_MS)
    setHoldProgress(progress)
    if (progress >= 1) {
      holdStart.current = null
      setHoldProgress(0)
      sendSos()
      return
    }
    frame.current = requestAnimationFrame(tick)
  }

  function startHold() {
    if (pending) return
    holdStart.current = performance.now()
    frame.current = requestAnimationFrame(tick)
  }

  function cancelHold() {
    holdStart.current = null
    if (frame.current) cancelAnimationFrame(frame.current)
    setHoldProgress(0)
  }

  const holdSecondsLeft = Math.ceil((1 - holdProgress) * (HOLD_MS / 1000))

  return (
    <div className="relative">
      {feedback && (
        <div
          role="alert"
          className={cn(
            'absolute inset-x-0 bottom-full z-[1000] mb-3 flex items-start gap-3 rounded-2xl p-4 shadow-xl',
            feedback.ok ? 'bg-red-600 text-white' : 'bg-foreground text-background',
          )}
        >
          {feedback.ok ? <CheckCircle2 className="mt-0.5 size-6 shrink-0" aria-hidden="true" /> : <TriangleAlert className="mt-0.5 size-6 shrink-0" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <p className="font-bold">{feedback.message}</p>
            {feedback.detail && <p className="mt-0.5 text-sm opacity-90">{feedback.detail}</p>}
            {feedback.ok && <p className="mt-0.5 text-sm opacity-90">Trung tâm điều hành đang liên hệ lại. Giữ bình tĩnh.</p>}
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Đóng thông báo"
            className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-black/10"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
      )}

      <button
        type="button"
        onPointerDown={startHold}
        onPointerUp={cancelHold}
        onPointerLeave={cancelHold}
        onPointerCancel={cancelHold}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) startHold()
        }}
        onKeyUp={cancelHold}
        onContextMenu={(e) => e.preventDefault()}
        disabled={pending}
        aria-label="Gửi tín hiệu khẩn cấp SOS. Nhấn giữ 2 giây"
        className="relative flex h-24 w-full touch-none select-none items-center justify-center gap-3 overflow-hidden rounded-2xl bg-red-600 px-4 text-white shadow-md disabled:opacity-70"
      >
        <span className="absolute inset-y-0 left-0 bg-red-900/60" style={{ width: `${holdProgress * 100}%` }} aria-hidden="true" />
        {pending ? (
          <Loader2 className="relative size-10 animate-spin" aria-hidden="true" />
        ) : (
          <Siren className={cn('relative size-10 shrink-0', holdProgress > 0 && 'animate-pulse')} strokeWidth={2.2} aria-hidden="true" />
        )}
        <span className="relative text-left leading-tight">
          <span className="block text-xl font-extrabold">SOS khẩn cấp</span>
          <span className="text-sm font-semibold opacity-90">
            {holdProgress > 0 ? `Tiếp tục giữ… ${holdSecondsLeft}s` : 'Nhấn giữ 2 giây'}
          </span>
        </span>
      </button>
    </div>
  )
}
